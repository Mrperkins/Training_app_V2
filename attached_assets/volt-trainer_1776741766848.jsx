import { useState, useEffect } from "react";

// ── Design Tokens ────────────────────────────────────────────────
const C = {
  bg:          "#060608",
  surface:     "#0e0e12",
  surfaceAlt:  "#141418",
  surfaceHov:  "#1a1a20",
  border:      "#1c1c24",
  borderLight: "#252530",
  volt:        "#C8FF00",
  voltDim:     "#8fb300",
  voltGlow:    "rgba(200,255,0,0.10)",
  voltGlow2:   "rgba(200,255,0,0.04)",
  white:       "#F4F4F6",
  gray:        "#6b6b7a",
  grayMid:     "#3a3a48",
  red:         "#FF4444",
  redGlow:     "rgba(255,68,68,0.10)",
  orange:      "#FF9500",
  blue:        "#4A8FFF",
  blueGlow:    "rgba(74,143,255,0.10)",
  green:       "#00D084",
};

// ── Helpers ──────────────────────────────────────────────────────
const Tag = ({ children, color = C.volt, bg }) => (
  <span style={{
    background: bg || `${color}18`,
    border: `1px solid ${color}44`,
    color,
    fontSize: 10, fontWeight: 700, letterSpacing: 1.2,
    textTransform: "uppercase", padding: "2px 7px", borderRadius: 3,
    fontFamily: "'Bebas Neue', sans-serif",
  }}>{children}</span>
);

const Avatar = ({ name, size = 40, color = C.volt, img }) => (
  <div style={{
    width: size, height: size, borderRadius: "50%", flexShrink: 0,
    background: `linear-gradient(135deg, ${color}22, ${color}08)`,
    border: `1.5px solid ${color}55`,
    display: "flex", alignItems: "center", justifyContent: "center",
    fontFamily: "'Bebas Neue', sans-serif",
    fontSize: size * 0.35, color, letterSpacing: 0.5,
  }}>
    {name.split(" ").map(n => n[0]).join("").slice(0,2)}
  </div>
);

const StatCard = ({ label, value, sub, accent, icon, onClick }) => (
  <div onClick={onClick} style={{
    background: C.surface, border: `1px solid ${C.border}`,
    borderRadius: 12, padding: "14px 16px", flex: 1, minWidth: 0,
    cursor: onClick ? "pointer" : "default",
  }}>
    {icon && <div style={{ fontSize: 18, marginBottom: 6 }}>{icon}</div>}
    <div style={{ color: C.gray, fontSize: 10, letterSpacing: 1.3, textTransform: "uppercase", marginBottom: 3 }}>{label}</div>
    <div style={{ color: accent || C.white, fontFamily: "'Bebas Neue', sans-serif", fontSize: 26, letterSpacing: 0.5, lineHeight: 1 }}>{value}</div>
    {sub && <div style={{ color: C.gray, fontSize: 11, marginTop: 3 }}>{sub}</div>}
  </div>
);

const Bar = ({ pct, color = C.volt, height = 4 }) => (
  <div style={{ background: C.surfaceAlt, borderRadius: height, height, overflow: "hidden" }}>
    <div style={{
      height: "100%", borderRadius: height, width: `${Math.min(100, pct * 100)}%`,
      background: `linear-gradient(90deg, ${color}99, ${color})`,
      transition: "width 0.6s ease",
    }} />
  </div>
);

const Divider = ({ label }) => (
  <div style={{ display: "flex", alignItems: "center", gap: 10, margin: "16px 0 12px" }}>
    <div style={{ flex: 1, height: 1, background: C.border }} />
    {label && <span style={{ color: C.gray, fontSize: 10, letterSpacing: 1.5, textTransform: "uppercase", whiteSpace: "nowrap" }}>{label}</span>}
    <div style={{ flex: 1, height: 1, background: C.border }} />
  </div>
);

// ── Data ─────────────────────────────────────────────────────────
const CLIENTS = [
  {
    id: 1, name: "Marcus Johnson", initials: "MJ", goal: "Hypertrophy", plan: "PPL — 5 days/wk",
    adherence: 94, streak: 11, lastSeen: "Today", sessionsThisWeek: 3, totalSessions: 47,
    status: "on-track", accentColor: C.volt, weight: "182 lbs", age: 29,
    note: "Strong push this week. Bench PR incoming.",
    weekSessions: [true, true, false, true, true, false, false],
    lifts: [
      { name: "Bench Press", current: "205 lbs", change: "+20", pct: 0.78 },
      { name: "Squat",       current: "275 lbs", change: "+30", pct: 0.85 },
      { name: "Deadlift",    current: "325 lbs", change: "+25", pct: 0.90 },
    ],
    recentSessions: [
      { name: "Push Day A", date: "Apr 20", duration: "54 min", vol: "24,200 lbs", prs: 1 },
      { name: "Pull Day B", date: "Apr 18", duration: "49 min", vol: "20,800 lbs", prs: 0 },
      { name: "Leg Day A",  date: "Apr 16", duration: "62 min", vol: "29,100 lbs", prs: 1 },
    ],
    aiInsight: "Marcus hit a new deadlift PR this week (+5 lbs). Volume trend is up 22% month-over-month. Recommend introducing tempo work on bench to break through the 210 plateau. Recovery metrics suggest he can handle a 4th lower-body day.",
  },
  {
    id: 2, name: "Keisha Thompson", initials: "KT", goal: "Fat Loss + Tone", plan: "Full Body — 3 days/wk",
    adherence: 79, streak: 4, lastSeen: "Yesterday", sessionsThisWeek: 2, totalSessions: 28,
    status: "on-track", accentColor: C.blue, weight: "148 lbs", age: 34,
    note: "Cardio compliance dropped. Check in this week.",
    weekSessions: [true, false, true, false, true, false, false],
    lifts: [
      { name: "Hip Thrust",   current: "135 lbs", change: "+20", pct: 0.65 },
      { name: "DB Shoulder",  current: "25 lbs",  change: "+5",  pct: 0.55 },
      { name: "Goblet Squat", current: "50 lbs",  change: "+10", pct: 0.60 },
    ],
    recentSessions: [
      { name: "Full Body A", date: "Apr 19", duration: "41 min", vol: "12,400 lbs", prs: 0 },
      { name: "Full Body B", date: "Apr 16", duration: "38 min", vol: "11,900 lbs", prs: 0 },
      { name: "Full Body A", date: "Apr 13", duration: "43 min", vol: "12,100 lbs", prs: 1 },
    ],
    aiInsight: "Keisha's session volume is consistent but cardio add-ons have a 40% completion rate. She performs best in morning sessions (before noon). Suggest shifting her check-in to Sundays for better week prep. Strength is progressing — hip thrust up 20 lbs in 6 weeks.",
  },
  {
    id: 3, name: "Devon Richards", initials: "DR", goal: "Powerlifting", plan: "4-Day Conjugate",
    adherence: 97, streak: 22, lastSeen: "Today", sessionsThisWeek: 4, totalSessions: 89,
    status: "elite", accentColor: C.orange, weight: "215 lbs", age: 26,
    note: "Elite consistency. Comp prep starts May 1.",
    weekSessions: [true, true, true, true, false, false, false],
    lifts: [
      { name: "Squat",    current: "455 lbs", change: "+15", pct: 0.96 },
      { name: "Bench",    current: "310 lbs", change: "+10", pct: 0.92 },
      { name: "Deadlift", current: "500 lbs", change: "+20", pct: 0.99 },
    ],
    recentSessions: [
      { name: "Max Effort Lower", date: "Apr 20", duration: "71 min", vol: "38,000 lbs", prs: 2 },
      { name: "Dynamic Upper",   date: "Apr 18", duration: "55 min", vol: "24,500 lbs", prs: 0 },
      { name: "Max Effort Upper", date: "Apr 17", duration: "68 min", vol: "31,200 lbs", prs: 1 },
    ],
    aiInsight: "Devon is peaking optimally for his May comp. Deadlift is at an all-time high. Recommend reducing accessory volume by 15% in the final 2 weeks to prioritize CNS recovery. His squat depth has improved — judge-ready based on video log.",
  },
  {
    id: 4, name: "Priya Sharma", initials: "PS", goal: "General Fitness", plan: "3-Day Full Body",
    adherence: 58, streak: 0, lastSeen: "5 days ago", sessionsThisWeek: 1, totalSessions: 14,
    status: "at-risk", accentColor: C.red, weight: "134 lbs", age: 31,
    note: "Missed 3 sessions. Needs re-engagement message.",
    weekSessions: [false, false, false, false, true, false, false],
    lifts: [
      { name: "Goblet Squat", current: "35 lbs", change: "+5",  pct: 0.38 },
      { name: "DB Row",       current: "30 lbs", change: "+5",  pct: 0.42 },
      { name: "Push-up",      current: "12 reps", change: "+4", pct: 0.35 },
    ],
    recentSessions: [
      { name: "Full Body A", date: "Apr 15", duration: "34 min", vol: "6,800 lbs", prs: 0 },
      { name: "Full Body B", date: "Apr 9",  duration: "31 min", vol: "6,200 lbs", prs: 0 },
      { name: "Full Body A", date: "Apr 3",  duration: "36 min", vol: "7,100 lbs", prs: 1 },
    ],
    aiInsight: "Priya has missed 3 of 4 scheduled sessions this week. Attendance historically drops when sessions exceed 40 minutes — consider shortening to 30-min express formats. A check-in message is overdue. Early morning slots have 2× completion rate for her profile.",
  },
];

const STATUS_META = {
  "on-track": { label: "On Track",  color: C.volt  },
  "elite":    { label: "Elite",     color: C.orange },
  "at-risk":  { label: "At Risk",   color: C.red    },
};

// ── Screens ──────────────────────────────────────────────────────

// 1. ROSTER
const RosterScreen = ({ onSelect, onAdd }) => {
  const [filter, setFilter] = useState("all");

  const filtered = filter === "all" ? CLIENTS
    : filter === "at-risk" ? CLIENTS.filter(c => c.status === "at-risk")
    : CLIENTS.filter(c => c.status !== "at-risk");

  return (
    <div style={{ padding: "0 0 20px" }}>
      {/* Header */}
      <div style={{ padding: "22px 20px 16px" }}>
        <div style={{ color: C.gray, fontSize: 11, letterSpacing: 1.5, textTransform: "uppercase" }}>VOLT Trainer</div>
        <div style={{ color: C.white, fontFamily: "'Bebas Neue', sans-serif", fontSize: 34, letterSpacing: 1.5, lineHeight: 1 }}>
          CLIENT<br /><span style={{ color: C.volt }}>ROSTER</span>
        </div>
      </div>

      {/* Overview tiles */}
      <div style={{ padding: "0 20px 16px", display: "flex", gap: 8 }}>
        <StatCard label="Clients" value={CLIENTS.length} sub="active" accent={C.volt} />
        <StatCard label="Avg Adherence" value="82%" sub="+4% mo/mo" accent={C.green} />
        <StatCard label="At Risk" value={CLIENTS.filter(c=>c.status==="at-risk").length} sub="needs attention" accent={C.red} />
      </div>

      {/* Filter tabs */}
      <div style={{ padding: "0 20px 12px", display: "flex", gap: 6 }}>
        {[["all","All"], ["on-track","Active"], ["at-risk","At Risk"]].map(([k, l]) => (
          <button key={k} onClick={() => setFilter(k)} style={{
            background: filter === k ? C.volt : C.surface,
            border: `1px solid ${filter === k ? C.volt : C.border}`,
            color: filter === k ? "#000" : C.gray,
            borderRadius: 20, padding: "5px 14px", fontSize: 12, fontWeight: 700,
            cursor: "pointer", fontFamily: "'DM Sans', sans-serif",
          }}>{l}</button>
        ))}
      </div>

      {/* Client cards */}
      <div style={{ padding: "0 20px" }}>
        {filtered.map((c) => {
          const sm = STATUS_META[c.status];
          return (
            <div key={c.id} onClick={() => onSelect(c)} style={{
              background: C.surface, border: `1px solid ${C.border}`,
              borderRadius: 16, padding: "16px", marginBottom: 10,
              cursor: "pointer", position: "relative", overflow: "hidden",
            }}>
              {/* accent bar left */}
              <div style={{
                position: "absolute", left: 0, top: 0, bottom: 0, width: 3,
                background: c.accentColor, borderRadius: "16px 0 0 16px",
              }} />

              <div style={{ display: "flex", gap: 12, alignItems: "center", paddingLeft: 8 }}>
                <Avatar name={c.name} size={46} color={c.accentColor} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
                    <div>
                      <div style={{ color: C.white, fontSize: 15, fontWeight: 700, lineHeight: 1.2 }}>{c.name}</div>
                      <div style={{ color: C.gray, fontSize: 12, marginTop: 1 }}>{c.goal} · {c.plan}</div>
                    </div>
                    <Tag color={sm.color}>{sm.label}</Tag>
                  </div>

                  <div style={{ marginTop: 10 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 4 }}>
                      <span style={{ color: C.gray, fontSize: 11 }}>Weekly adherence</span>
                      <span style={{ color: c.adherence >= 85 ? C.volt : c.adherence >= 70 ? C.orange : C.red, fontSize: 11, fontWeight: 700 }}>{c.adherence}%</span>
                    </div>
                    <Bar pct={c.adherence / 100} color={c.adherence >= 85 ? C.volt : c.adherence >= 70 ? C.orange : C.red} />
                  </div>

                  <div style={{ display: "flex", gap: 12, marginTop: 10 }}>
                    <span style={{ color: C.gray, fontSize: 11 }}>🔥 {c.streak}d streak</span>
                    <span style={{ color: C.gray, fontSize: 11 }}>Last: {c.lastSeen}</span>
                    <span style={{ color: C.gray, fontSize: 11 }}>{c.sessionsThisWeek}/wk</span>
                  </div>
                </div>
              </div>

              {c.note && (
                <div style={{
                  marginTop: 10, marginLeft: 8, padding: "8px 12px",
                  background: `${c.accentColor}08`, border: `1px solid ${c.accentColor}22`,
                  borderRadius: 8, color: C.gray, fontSize: 12, lineHeight: 1.4,
                }}>
                  📋 {c.note}
                </div>
              )}
            </div>
          );
        })}

        {/* Add client */}
        <button onClick={onAdd} style={{
          width: "100%", background: "none", border: `1.5px dashed ${C.borderLight}`,
          borderRadius: 16, padding: "18px", color: C.gray, fontSize: 14, fontWeight: 600,
          cursor: "pointer", fontFamily: "'DM Sans', sans-serif", marginTop: 4,
        }}>
          + Add New Client
        </button>
      </div>
    </div>
  );
};

// 2. CLIENT DETAIL
const ClientDetailScreen = ({ client: c, onBack, onMessage }) => {
  const [tab, setTab] = useState("overview");
  const [aiLoading, setAiLoading] = useState(false);
  const [aiInsight, setAiInsight] = useState(c.aiInsight);
  const sm = STATUS_META[c.status];

  const refreshInsight = async () => {
    setAiLoading(true);
    try {
      const res = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model: "claude-sonnet-4-20250514",
          max_tokens: 1000,
          system: "You are VOLT AI, an elite fitness intelligence engine for personal trainers. Analyze client data and provide 2-3 sentence sharp, actionable coaching insights. No fluff. Be specific with numbers and recommendations.",
          messages: [{
            role: "user",
            content: `Analyze this client and give a fresh training insight:\nName: ${c.name}\nGoal: ${c.goal}\nAdherence: ${c.adherence}%\nStreak: ${c.streak} days\nPlan: ${c.plan}\nLifts: ${c.lifts.map(l=>`${l.name} ${l.current} (${l.change})`).join(", ")}\nNote: ${c.note}`
          }]
        })
      });
      const data = await res.json();
      setAiInsight(data.content?.[0]?.text || c.aiInsight);
    } catch {
      setAiInsight(c.aiInsight);
    }
    setAiLoading(false);
  };

  const TABS = ["overview", "progress", "sessions", "program"];

  return (
    <div style={{ padding: "0 0 30px" }}>
      {/* Back + header */}
      <div style={{
        padding: "14px 20px 16px",
        borderBottom: `1px solid ${C.border}`,
      }}>
        <button onClick={onBack} style={{ background: "none", border: "none", color: C.volt, fontSize: 13, fontWeight: 700, cursor: "pointer", marginBottom: 12, fontFamily: "'DM Sans', sans-serif" }}>
          ← Back to Roster
        </button>
        <div style={{ display: "flex", gap: 14, alignItems: "center" }}>
          <Avatar name={c.name} size={56} color={c.accentColor} />
          <div style={{ flex: 1 }}>
            <div style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 4 }}>
              <Tag color={sm.color}>{sm.label}</Tag>
              {c.streak > 14 && <Tag color={C.orange}>🔥 HOT STREAK</Tag>}
            </div>
            <div style={{ color: C.white, fontFamily: "'Bebas Neue', sans-serif", fontSize: 24, letterSpacing: 0.5, lineHeight: 1.1 }}>{c.name}</div>
            <div style={{ color: C.gray, fontSize: 12, marginTop: 2 }}>{c.goal} · {c.plan}</div>
          </div>
          <button onClick={() => onMessage(c)} style={{
            background: C.volt, border: "none", borderRadius: 10, padding: "8px 14px",
            fontFamily: "'Bebas Neue', sans-serif", fontSize: 14, letterSpacing: 1,
            color: "#000", cursor: "pointer",
          }}>MSG</button>
        </div>
      </div>

      {/* Quick stats */}
      <div style={{ padding: "14px 20px", display: "flex", gap: 8 }}>
        <StatCard label="Adherence" value={`${c.adherence}%`} accent={c.adherence >= 85 ? C.volt : C.orange} />
        <StatCard label="Streak"    value={`${c.streak}d`}    accent={C.orange} />
        <StatCard label="Sessions"  value={c.totalSessions}   sub="total" />
      </div>

      {/* Week heatmap */}
      <div style={{ padding: "0 20px 14px" }}>
        <div style={{ color: C.gray, fontSize: 10, letterSpacing: 1.4, textTransform: "uppercase", marginBottom: 8 }}>This Week</div>
        <div style={{ display: "flex", gap: 6 }}>
          {["M","T","W","T","F","S","S"].map((d, i) => (
            <div key={i} style={{ flex: 1, textAlign: "center" }}>
              <div style={{
                height: 32, borderRadius: 6,
                background: c.weekSessions[i] ? C.volt : C.surface,
                border: `1px solid ${c.weekSessions[i] ? C.volt : C.border}`,
                marginBottom: 4,
              }} />
              <div style={{ color: C.gray, fontSize: 10 }}>{d}</div>
            </div>
          ))}
        </div>
      </div>

      {/* Tabs */}
      <div style={{ padding: "0 20px 14px", display: "flex", gap: 4, overflowX: "auto" }}>
        {TABS.map(t => (
          <button key={t} onClick={() => setTab(t)} style={{
            background: tab === t ? C.volt : C.surface,
            border: `1px solid ${tab === t ? C.volt : C.border}`,
            color: tab === t ? "#000" : C.gray,
            borderRadius: 8, padding: "6px 14px", fontSize: 12, fontWeight: 700,
            cursor: "pointer", fontFamily: "'DM Sans', sans-serif", whiteSpace: "nowrap", flexShrink: 0,
            textTransform: "capitalize",
          }}>{t}</button>
        ))}
      </div>

      {/* Tab content */}
      <div style={{ padding: "0 20px" }}>

        {/* OVERVIEW */}
        {tab === "overview" && (
          <div>
            {/* AI Insight */}
            <div style={{
              background: `linear-gradient(135deg, #0c1500, #0f1c00)`,
              border: `1px solid ${C.volt}33`, borderRadius: 14, padding: 16, marginBottom: 16,
            }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
                <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                  <span style={{ fontSize: 16 }}>⚡</span>
                  <span style={{ color: C.volt, fontSize: 12, fontWeight: 700, letterSpacing: 0.5 }}>VOLT AI Insight</span>
                </div>
                <button onClick={refreshInsight} style={{
                  background: "none", border: `1px solid ${C.volt}44`, borderRadius: 6,
                  color: C.volt, fontSize: 11, padding: "3px 8px", cursor: "pointer",
                  fontFamily: "'DM Sans', sans-serif",
                }}>
                  {aiLoading ? "..." : "Refresh"}
                </button>
              </div>
              <div style={{ color: C.voltDim, fontSize: 13, lineHeight: 1.65 }}>
                {aiLoading ? "Analyzing client data..." : aiInsight}
              </div>
            </div>

            {/* Profile row */}
            <div style={{ display: "flex", gap: 8, marginBottom: 16 }}>
              <div style={{ flex: 1, background: C.surface, border: `1px solid ${C.border}`, borderRadius: 10, padding: "12px 14px" }}>
                <div style={{ color: C.gray, fontSize: 10, letterSpacing: 1.2, textTransform: "uppercase", marginBottom: 4 }}>Age</div>
                <div style={{ color: C.white, fontFamily: "'Bebas Neue', sans-serif", fontSize: 22 }}>{c.age}</div>
              </div>
              <div style={{ flex: 1, background: C.surface, border: `1px solid ${C.border}`, borderRadius: 10, padding: "12px 14px" }}>
                <div style={{ color: C.gray, fontSize: 10, letterSpacing: 1.2, textTransform: "uppercase", marginBottom: 4 }}>Weight</div>
                <div style={{ color: C.white, fontFamily: "'Bebas Neue', sans-serif", fontSize: 22 }}>{c.weight}</div>
              </div>
              <div style={{ flex: 1, background: C.surface, border: `1px solid ${C.border}`, borderRadius: 10, padding: "12px 14px" }}>
                <div style={{ color: C.gray, fontSize: 10, letterSpacing: 1.2, textTransform: "uppercase", marginBottom: 4 }}>Plan</div>
                <div style={{ color: C.white, fontSize: 12, fontWeight: 700, lineHeight: 1.3, marginTop: 2 }}>{c.plan}</div>
              </div>
            </div>

            {/* Next session */}
            <div style={{
              background: C.surface, border: `1px solid ${C.border}`,
              borderRadius: 14, padding: "14px 16px", marginBottom: 16,
            }}>
              <div style={{ color: C.gray, fontSize: 11, letterSpacing: 1.3, textTransform: "uppercase", marginBottom: 8 }}>Next Scheduled Session</div>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <div>
                  <div style={{ color: C.white, fontSize: 15, fontWeight: 700 }}>Push Day A</div>
                  <div style={{ color: C.gray, fontSize: 12 }}>Wed, Apr 22 · 6:00 AM</div>
                </div>
                <div style={{ display: "flex", gap: 8 }}>
                  <button style={{
                    background: "none", border: `1px solid ${C.border}`, borderRadius: 8,
                    color: C.gray, fontSize: 12, padding: "6px 12px", cursor: "pointer",
                    fontFamily: "'DM Sans', sans-serif",
                  }}>Reschedule</button>
                  <button style={{
                    background: C.volt, border: "none", borderRadius: 8,
                    color: "#000", fontSize: 12, fontWeight: 700, padding: "6px 12px", cursor: "pointer",
                    fontFamily: "'DM Sans', sans-serif",
                  }}>View Plan</button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* PROGRESS */}
        {tab === "progress" && (
          <div>
            <Divider label="Lift Tracker" />
            {c.lifts.map((l, i) => (
              <div key={i} style={{
                background: C.surface, border: `1px solid ${C.border}`,
                borderRadius: 12, padding: "14px 16px", marginBottom: 8,
              }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
                  <div style={{ color: C.white, fontSize: 14, fontWeight: 700 }}>{l.name}</div>
                  <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                    <span style={{ color: C.green, fontSize: 12, fontWeight: 700 }}>+{l.change}</span>
                    <span style={{ color: C.white, fontFamily: "'Bebas Neue', sans-serif", fontSize: 20 }}>{l.current}</span>
                  </div>
                </div>
                <Bar pct={l.pct} color={c.accentColor} height={5} />
                <div style={{ display: "flex", justifyContent: "space-between", marginTop: 4 }}>
                  <span style={{ color: C.gray, fontSize: 10 }}>Start</span>
                  <span style={{ color: C.gray, fontSize: 10 }}>{Math.round(l.pct * 100)}% to goal</span>
                </div>
              </div>
            ))}

            <Divider label="Body Metrics" />
            {[
              { label: "Starting Weight", value: c.status === "at-risk" ? "138 lbs" : c.status === "elite" ? "210 lbs" : "175 lbs" },
              { label: "Current Weight", value: c.weight },
              { label: "Sessions Completed", value: c.totalSessions },
            ].map((m, i) => (
              <div key={i} style={{
                display: "flex", justifyContent: "space-between",
                padding: "12px 0", borderBottom: `1px solid ${C.border}`,
              }}>
                <span style={{ color: C.gray, fontSize: 13 }}>{m.label}</span>
                <span style={{ color: C.white, fontSize: 13, fontWeight: 700 }}>{m.value}</span>
              </div>
            ))}
          </div>
        )}

        {/* SESSIONS */}
        {tab === "sessions" && (
          <div>
            <Divider label="Session History" />
            {c.recentSessions.map((s, i) => (
              <div key={i} style={{
                background: C.surface, border: `1px solid ${C.border}`,
                borderRadius: 12, padding: "14px 16px", marginBottom: 8,
              }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
                  <div>
                    <div style={{ color: C.white, fontSize: 14, fontWeight: 700 }}>{s.name}</div>
                    <div style={{ color: C.gray, fontSize: 12, marginTop: 2 }}>{s.date} · {s.duration}</div>
                  </div>
                  <div style={{ textAlign: "right" }}>
                    <div style={{ color: C.white, fontSize: 13, fontWeight: 600 }}>{s.vol}</div>
                    {s.prs > 0 && <Tag color={C.volt}>{s.prs} PR</Tag>}
                  </div>
                </div>
                <div style={{ marginTop: 10, display: "flex", gap: 8 }}>
                  <button style={{
                    flex: 1, background: "none", border: `1px solid ${C.border}`, borderRadius: 8,
                    color: C.gray, fontSize: 12, padding: "7px 0", cursor: "pointer",
                    fontFamily: "'DM Sans', sans-serif",
                  }}>View Details</button>
                  <button style={{
                    flex: 1, background: "none", border: `1px solid ${C.border}`, borderRadius: 8,
                    color: C.gray, fontSize: 12, padding: "7px 0", cursor: "pointer",
                    fontFamily: "'DM Sans', sans-serif",
                  }}>Add Note</button>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* PROGRAM */}
        {tab === "program" && (
          <div>
            <Divider label="Current Program" />
            <div style={{
              background: `linear-gradient(135deg, ${C.surfaceAlt}, ${C.surface})`,
              border: `1px solid ${C.border}`,
              borderRadius: 14, padding: 16, marginBottom: 14,
            }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 12 }}>
                <div>
                  <div style={{ color: C.white, fontFamily: "'Bebas Neue', sans-serif", fontSize: 20, letterSpacing: 0.5 }}>{c.plan}</div>
                  <div style={{ color: C.gray, fontSize: 12 }}>Active · Week 6 of 12</div>
                </div>
                <Tag color={c.accentColor}>ACTIVE</Tag>
              </div>
              <Bar pct={0.5} color={c.accentColor} height={6} />
              <div style={{ color: C.gray, fontSize: 11, marginTop: 6 }}>50% complete — 6 weeks remaining</div>
            </div>

            {["Monday","Wednesday","Friday"].map((day, i) => (
              <div key={i} style={{
                background: C.surface, border: `1px solid ${C.border}`,
                borderRadius: 10, padding: "12px 14px", marginBottom: 8,
                display: "flex", justifyContent: "space-between", alignItems: "center",
              }}>
                <div>
                  <div style={{ color: C.gray, fontSize: 10, letterSpacing: 1.2, textTransform: "uppercase" }}>{day}</div>
                  <div style={{ color: C.white, fontSize: 13, fontWeight: 700, marginTop: 2 }}>
                    {["Push Day A", "Pull Day B", "Legs + Core"][i]}
                  </div>
                </div>
                <button style={{
                  background: "none", border: `1px solid ${C.border}`, borderRadius: 8,
                  color: C.volt, fontSize: 12, padding: "5px 12px", cursor: "pointer",
                  fontFamily: "'DM Sans', sans-serif", fontWeight: 700,
                }}>Edit</button>
              </div>
            ))}

            <button style={{
              width: "100%", background: C.volt, border: "none", borderRadius: 12,
              padding: "14px 0", fontFamily: "'Bebas Neue', sans-serif", fontSize: 17,
              letterSpacing: 2, color: "#000", cursor: "pointer", marginTop: 8,
            }}>SWAP PROGRAM</button>
          </div>
        )}
      </div>
    </div>
  );
};

// 3. MESSAGE COMPOSER
const MessageScreen = ({ client: c, onBack }) => {
  const [input, setInput] = useState("");
  const [messages, setMessages] = useState([
    { text: `Hey ${c.name.split(" ")[0]}! Your consistency this week has been 🔥 Keep pushing.`, me: true, time: "Mon 9:02am" },
    { text: "Thanks coach! Feeling strong. Is it okay if I swap Friday to Saturday?", me: false, time: "Mon 9:15am" },
    { text: "Absolutely — just make sure you get that rest day in between.", me: true, time: "Mon 9:18am" },
  ]);
  const [aiLoading, setAiLoading] = useState(false);

  const generateAIMessage = async (type) => {
    setAiLoading(true);
    const prompts = {
      checkin: `Write a brief, warm check-in message to my client ${c.name} (goal: ${c.goal}, adherence: ${c.adherence}%). 1-2 sentences, trainer tone, encouraging but direct.`,
      motivation: `Write a short motivational message for my client ${c.name} who has a ${c.streak}-day streak and is working toward ${c.goal}. Keep it punchy and real, 1-2 sentences.`,
      alert: `Write a re-engagement message for my client ${c.name} who has ${c.adherence}% adherence and missed sessions. Be direct but supportive, not guilt-tripping. 2 sentences max.`,
    };
    try {
      const res = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model: "claude-sonnet-4-20250514",
          max_tokens: 1000,
          system: "You are a highly skilled personal trainer writing brief messages to clients. Be genuine, human, direct. Never use emojis unless essential. No AI-sounding filler.",
          messages: [{ role: "user", content: prompts[type] }]
        })
      });
      const data = await res.json();
      setInput(data.content?.[0]?.text || "");
    } catch { setInput("Hey, checking in — how are you feeling this week?"); }
    setAiLoading(false);
  };

  const send = () => {
    if (!input.trim()) return;
    const now = new Date();
    setMessages(prev => [...prev, {
      text: input, me: true,
      time: now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
    }]);
    setInput("");
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100vh" }}>
      {/* Header */}
      <div style={{
        padding: "14px 20px", display: "flex", alignItems: "center", gap: 12,
        borderBottom: `1px solid ${C.border}`, background: C.bg,
        position: "sticky", top: 0, zIndex: 10,
      }}>
        <button onClick={onBack} style={{ background: "none", border: "none", color: C.volt, fontSize: 20, cursor: "pointer" }}>←</button>
        <Avatar name={c.name} size={36} color={c.accentColor} />
        <div>
          <div style={{ color: C.white, fontSize: 14, fontWeight: 700 }}>{c.name}</div>
          <div style={{ color: C.green, fontSize: 11 }}>● Active now</div>
        </div>
      </div>

      {/* AI draft buttons */}
      <div style={{ padding: "10px 16px", display: "flex", gap: 6, borderBottom: `1px solid ${C.border}`, overflowX: "auto" }}>
        <span style={{ color: C.gray, fontSize: 11, whiteSpace: "nowrap", alignSelf: "center" }}>⚡ Draft:</span>
        {[["checkin","Check-in"], ["motivation","Hype Up"], ["alert","Re-engage"]].map(([k, l]) => (
          <button key={k} onClick={() => generateAIMessage(k)} style={{
            background: C.surface, border: `1px solid ${C.border}`,
            borderRadius: 20, padding: "4px 12px", color: C.gray, fontSize: 12,
            cursor: "pointer", fontFamily: "'DM Sans', sans-serif", whiteSpace: "nowrap", flexShrink: 0,
          }}>
            {aiLoading ? "..." : l}
          </button>
        ))}
      </div>

      {/* Messages */}
      <div style={{ flex: 1, overflowY: "auto", padding: "16px" }}>
        {messages.map((m, i) => (
          <div key={i} style={{ display: "flex", justifyContent: m.me ? "flex-end" : "flex-start", marginBottom: 12 }}>
            {!m.me && <Avatar name={c.name} size={28} color={c.accentColor} />}
            <div style={{ maxWidth: "78%", marginLeft: m.me ? 0 : 8 }}>
              <div style={{
                background: m.me ? C.volt : C.surface,
                border: m.me ? "none" : `1px solid ${C.border}`,
                borderRadius: m.me ? "16px 16px 4px 16px" : "16px 16px 16px 4px",
                padding: "10px 14px", color: m.me ? "#000" : C.white,
                fontSize: 13, lineHeight: 1.5,
              }}>{m.text}</div>
              <div style={{ color: C.gray, fontSize: 10, marginTop: 3, textAlign: m.me ? "right" : "left" }}>{m.time}</div>
            </div>
          </div>
        ))}
      </div>

      {/* Input */}
      <div style={{ padding: "10px 16px 20px", borderTop: `1px solid ${C.border}`, background: C.bg }}>
        <div style={{ display: "flex", gap: 8 }}>
          <input
            value={input}
            onChange={e => setInput(e.target.value)}
            onKeyDown={e => e.key === "Enter" && send()}
            placeholder="Write a message..."
            style={{
              flex: 1, background: C.surface, border: `1px solid ${C.border}`,
              borderRadius: 12, padding: "11px 14px", color: C.white, fontSize: 13,
              fontFamily: "'DM Sans', sans-serif", outline: "none",
            }}
          />
          <button onClick={send} style={{
            background: C.volt, border: "none", borderRadius: 12,
            width: 44, height: 44, cursor: "pointer", fontSize: 18, flexShrink: 0,
          }}>→</button>
        </div>
      </div>
    </div>
  );
};

// 4. ADD CLIENT FLOW
const AddClientScreen = ({ onBack }) => {
  const [step, setStep] = useState(0);
  const [form, setForm] = useState({ name:"", age:"", weight:"", goal:"", plan:"", sessionsPerWeek:"3" });
  const set = (k, v) => setForm(p => ({...p, [k]: v}));

  const goals = ["Hypertrophy", "Fat Loss", "Powerlifting", "General Fitness", "Athletic Performance", "Endurance"];
  const plans = ["Full Body 3x/wk", "PPL 6x/wk", "Upper/Lower 4x/wk", "4-Day Conjugate", "Custom"];

  const steps = [
    {
      title: "Client Info",
      content: (
        <div>
          {[["Full Name", "name", "text", "e.g. Alex Rivera"],
            ["Age",       "age",  "number", "e.g. 28"],
            ["Weight",    "weight","text", "e.g. 175 lbs"],
          ].map(([l, k, t, p]) => (
            <div key={k} style={{ marginBottom: 16 }}>
              <div style={{ color: C.gray, fontSize: 11, letterSpacing: 1.2, textTransform: "uppercase", marginBottom: 6 }}>{l}</div>
              <input
                type={t} placeholder={p} value={form[k]}
                onChange={e => set(k, e.target.value)}
                style={{
                  width: "100%", background: C.surface, border: `1px solid ${C.border}`,
                  borderRadius: 10, padding: "12px 14px", color: C.white, fontSize: 14,
                  fontFamily: "'DM Sans', sans-serif", outline: "none",
                }}
              />
            </div>
          ))}
        </div>
      )
    },
    {
      title: "Training Goal",
      content: (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {goals.map(g => (
            <button key={g} onClick={() => set("goal", g)} style={{
              background: form.goal === g ? C.voltGlow : C.surface,
              border: `1px solid ${form.goal === g ? C.volt : C.border}`,
              borderRadius: 12, padding: "14px 16px", cursor: "pointer",
              display: "flex", justifyContent: "space-between", alignItems: "center",
              fontFamily: "'DM Sans', sans-serif",
            }}>
              <span style={{ color: form.goal === g ? C.volt : C.white, fontSize: 14, fontWeight: 600 }}>{g}</span>
              {form.goal === g && <span style={{ color: C.volt }}>✓</span>}
            </button>
          ))}
        </div>
      )
    },
    {
      title: "Training Plan",
      content: (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {plans.map(p => (
            <button key={p} onClick={() => set("plan", p)} style={{
              background: form.plan === p ? C.voltGlow : C.surface,
              border: `1px solid ${form.plan === p ? C.volt : C.border}`,
              borderRadius: 12, padding: "14px 16px", cursor: "pointer",
              display: "flex", justifyContent: "space-between", alignItems: "center",
              fontFamily: "'DM Sans', sans-serif",
            }}>
              <span style={{ color: form.plan === p ? C.volt : C.white, fontSize: 14, fontWeight: 600 }}>{p}</span>
              {form.plan === p && <span style={{ color: C.volt }}>✓</span>}
            </button>
          ))}
        </div>
      )
    },
    {
      title: "Confirm & Add",
      content: (
        <div>
          <div style={{
            background: C.surface, border: `1px solid ${C.border}`,
            borderRadius: 14, overflow: "hidden", marginBottom: 16,
          }}>
            {[
              ["Name", form.name || "—"],
              ["Age", form.age ? `${form.age} yrs` : "—"],
              ["Weight", form.weight || "—"],
              ["Goal", form.goal || "—"],
              ["Plan", form.plan || "—"],
            ].map(([l, v], i, arr) => (
              <div key={l} style={{
                display: "flex", justifyContent: "space-between",
                padding: "12px 16px",
                borderBottom: i < arr.length - 1 ? `1px solid ${C.border}` : "none",
              }}>
                <span style={{ color: C.gray, fontSize: 13 }}>{l}</span>
                <span style={{ color: C.white, fontSize: 13, fontWeight: 700 }}>{v}</span>
              </div>
            ))}
          </div>
          <div style={{
            background: C.voltGlow2, border: `1px solid ${C.volt}22`,
            borderRadius: 12, padding: "12px 14px", marginBottom: 16,
          }}>
            <div style={{ color: C.voltDim, fontSize: 12, lineHeight: 1.6 }}>
              ⚡ VOLT AI will generate a personalized program and set up progress tracking for this client automatically.
            </div>
          </div>
        </div>
      )
    }
  ];

  return (
    <div style={{ padding: "0 0 30px" }}>
      <div style={{ padding: "16px 20px 20px", borderBottom: `1px solid ${C.border}` }}>
        <button onClick={onBack} style={{ background: "none", border: "none", color: C.volt, fontSize: 13, fontWeight: 700, cursor: "pointer", marginBottom: 12, fontFamily: "'DM Sans', sans-serif" }}>
          ← Cancel
        </button>
        <div style={{ color: C.gray, fontSize: 11, letterSpacing: 1.5, textTransform: "uppercase" }}>Step {step + 1} of {steps.length}</div>
        <div style={{ color: C.white, fontFamily: "'Bebas Neue', sans-serif", fontSize: 28, letterSpacing: 1 }}>
          {steps[step].title.toUpperCase()}
        </div>
        {/* Step progress */}
        <div style={{ display: "flex", gap: 4, marginTop: 12 }}>
          {steps.map((_, i) => (
            <div key={i} style={{
              flex: 1, height: 3, borderRadius: 2,
              background: i <= step ? C.volt : C.border,
              transition: "background 0.3s",
            }} />
          ))}
        </div>
      </div>

      <div style={{ padding: "20px 20px 0" }}>
        {steps[step].content}
      </div>

      <div style={{ padding: "20px 20px 0", display: "flex", gap: 10 }}>
        {step > 0 && (
          <button onClick={() => setStep(s => s - 1)} style={{
            flex: 1, background: C.surface, border: `1px solid ${C.border}`,
            borderRadius: 12, padding: "14px 0", color: C.white,
            fontFamily: "'Bebas Neue', sans-serif", fontSize: 17, letterSpacing: 1, cursor: "pointer",
          }}>BACK</button>
        )}
        <button onClick={() => step < steps.length - 1 ? setStep(s => s + 1) : onBack()} style={{
          flex: 2, background: C.volt, border: "none",
          borderRadius: 12, padding: "14px 0", color: "#000",
          fontFamily: "'Bebas Neue', sans-serif", fontSize: 17, letterSpacing: 1, cursor: "pointer",
        }}>
          {step < steps.length - 1 ? "CONTINUE →" : "ADD CLIENT ✓"}
        </button>
      </div>
    </div>
  );
};

// ── Shell ────────────────────────────────────────────────────────
export default function App() {
  const [screen, setScreen] = useState("roster");
  const [selectedClient, setSelectedClient] = useState(null);

  const goToClient = (c) => { setSelectedClient(c); setScreen("detail"); };
  const goToMessage = (c) => { setSelectedClient(c); setScreen("message"); };
  const goToRoster = () => { setSelectedClient(null); setScreen("roster"); };
  const goToAdd = () => setScreen("add");

  return (
    <>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Bebas+Neue&family=DM+Sans:ital,wght@0,400;0,600;0,700;1,400&display=swap');
        * { box-sizing: border-box; margin: 0; padding: 0; }
        body { background: ${C.bg}; }
        ::-webkit-scrollbar { width: 0; height: 0; }
        input, button { font-family: 'DM Sans', sans-serif; }
        input::placeholder { color: ${C.gray}; }
        @keyframes fadeIn { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: translateY(0); } }
      `}</style>
      <div style={{
        background: C.bg, minHeight: "100vh", maxWidth: 430,
        margin: "0 auto", fontFamily: "'DM Sans', sans-serif",
        color: C.white, overflowX: "hidden",
        animation: "fadeIn 0.25s ease",
      }}>
        {/* Top bar */}
        <div style={{
          position: "sticky", top: 0, zIndex: 100,
          background: `${C.bg}ee`, backdropFilter: "blur(16px)",
          borderBottom: `1px solid ${C.border}`,
          padding: "10px 20px",
          display: "flex", alignItems: "center", justifyContent: "space-between",
        }}>
          <div style={{ fontFamily: "'Bebas Neue', sans-serif", fontSize: 22, letterSpacing: 4, color: C.volt }}>
            VOLT<span style={{ color: C.white }}>AI</span>
            <span style={{ color: C.gray, fontSize: 12, fontFamily: "'DM Sans', sans-serif", letterSpacing: 0, marginLeft: 8, fontWeight: 700 }}>TRAINER</span>
          </div>
          <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <div style={{
              background: C.voltGlow, border: `1px solid ${C.volt}33`,
              borderRadius: 20, padding: "3px 10px",
              display: "flex", alignItems: "center", gap: 5,
            }}>
              <div style={{ width: 6, height: 6, borderRadius: "50%", background: C.volt }} />
              <span style={{ color: C.volt, fontSize: 11, fontWeight: 700, letterSpacing: 0.5 }}>
                {CLIENTS.length} CLIENTS
              </span>
            </div>
          </div>
        </div>

        {/* Screen router */}
        <div style={{ overflowY: "auto" }}>
          {screen === "roster"  && <RosterScreen onSelect={goToClient} onAdd={goToAdd} />}
          {screen === "detail"  && selectedClient && <ClientDetailScreen client={selectedClient} onBack={goToRoster} onMessage={goToMessage} />}
          {screen === "message" && selectedClient && <MessageScreen client={selectedClient} onBack={() => setScreen("detail")} />}
          {screen === "add"     && <AddClientScreen onBack={goToRoster} />}
        </div>
      </div>
    </>
  );
}
