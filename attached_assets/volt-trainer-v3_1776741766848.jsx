import { useState, useEffect, useRef } from "react";

const C = {
  bg: "#060608", surface: "#0e0e12", surfaceAlt: "#141418", surfaceHov: "#1a1a20",
  border: "#1c1c24", borderLight: "#252530",
  volt: "#C8FF00", voltDim: "#8fb300", voltGlow: "rgba(200,255,0,0.10)", voltGlow2: "rgba(200,255,0,0.04)",
  white: "#F4F4F6", gray: "#6b6b7a", grayMid: "#3a3a48",
  red: "#FF4444", redGlow: "rgba(255,68,68,0.10)",
  orange: "#FF9500", orangeGlow: "rgba(255,149,0,0.10)",
  blue: "#4A8FFF", blueGlow: "rgba(74,143,255,0.10)",
  green: "#00D084", greenGlow: "rgba(0,208,132,0.10)",
  purple: "#A855F7", purpleGlow: "rgba(168,85,247,0.10)",
};

// ── Micro Components ─────────────────────────────────────────────
const Tag = ({ children, color = C.volt, size = "md" }) => (
  <span style={{
    background: `${color}18`, border: `1px solid ${color}44`, color,
    fontSize: size === "sm" ? 9 : 10, fontWeight: 700, letterSpacing: 1.2, textTransform: "uppercase",
    padding: size === "sm" ? "1px 5px" : "2px 7px", borderRadius: 3,
    fontFamily: "'Bebas Neue', sans-serif", whiteSpace: "nowrap", display: "inline-block",
  }}>{children}</span>
);

const Avatar = ({ name, size = 40, color = C.volt, status }) => (
  <div style={{ position: "relative", flexShrink: 0 }}>
    <div style={{
      width: size, height: size, borderRadius: "50%",
      background: `linear-gradient(135deg, ${color}22, ${color}08)`,
      border: `1.5px solid ${color}55`,
      display: "flex", alignItems: "center", justifyContent: "center",
      fontFamily: "'Bebas Neue', sans-serif", fontSize: size * 0.34, color, letterSpacing: 0.5,
    }}>{name.split(" ").map(n => n[0]).join("").slice(0,2)}</div>
    {status && (
      <div style={{
        position: "absolute", bottom: -1, right: -1, width: 11, height: 11, borderRadius: "50%",
        background: status === "online" ? C.green : status === "alert" ? C.red : C.orange,
        border: `2px solid ${C.bg}`,
      }} />
    )}
  </div>
);

const Bar = ({ pct, color = C.volt, height = 4, animated }) => (
  <div style={{ background: C.surfaceAlt, borderRadius: height, height, overflow: "hidden" }}>
    <div style={{
      height: "100%", borderRadius: height, width: `${Math.min(100, Math.max(0, pct * 100))}%`,
      background: `linear-gradient(90deg, ${color}88, ${color})`,
      transition: "width 0.6s ease",
      animation: animated ? "shimmer 2s infinite" : "none",
    }} />
  </div>
);

const Card = ({ children, accent, glow, style = {}, onClick }) => (
  <div onClick={onClick} style={{
    background: glow ? `linear-gradient(135deg, ${glow}, transparent)` : C.surface,
    border: `1px solid ${accent || C.border}`,
    borderRadius: 14, padding: 16,
    cursor: onClick ? "pointer" : "default",
    ...style,
  }}>{children}</div>
);

const SectionLabel = ({ children, action, actionColor = C.volt }) => (
  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10, marginTop: 4 }}>
    <div style={{ color: C.gray, fontSize: 10, letterSpacing: 1.6, textTransform: "uppercase" }}>{children}</div>
    {action && <div style={{ color: actionColor, fontSize: 11, fontWeight: 700, cursor: "pointer" }}>{action}</div>}
  </div>
);

const StatTile = ({ label, value, sub, accent = C.white, icon, trend }) => (
  <div style={{ background: C.surface, border: `1px solid ${C.border}`, borderRadius: 12, padding: "12px 14px", flex: 1, minWidth: 0 }}>
    {icon && <div style={{ fontSize: 14, marginBottom: 4 }}>{icon}</div>}
    <div style={{ color: C.gray, fontSize: 9, letterSpacing: 1.3, textTransform: "uppercase", marginBottom: 3 }}>{label}</div>
    <div style={{ display: "flex", alignItems: "baseline", gap: 4 }}>
      <div style={{ color: accent, fontFamily: "'Bebas Neue', sans-serif", fontSize: 22, letterSpacing: 0.5, lineHeight: 1 }}>{value}</div>
      {trend && <span style={{ color: trend.startsWith("+") ? C.green : C.red, fontSize: 10, fontWeight: 700 }}>{trend}</span>}
    </div>
    {sub && <div style={{ color: C.gray, fontSize: 10, marginTop: 3 }}>{sub}</div>}
  </div>
);

// ── Mock Data ────────────────────────────────────────────────────
const CLIENTS = [
  {
    id: 1, name: "Marcus Johnson", goal: "Hypertrophy", adherence: 94, streak: 11,
    lastSeen: "Today", status: "elite", accentColor: C.volt, hrv: 62, sleep: 7.2,
    plan: { name: "Push/Pull/Legs", week: 6, totalWeeks: 12 },
    alert: null, trend: "up",
  },
  {
    id: 2, name: "Keisha Thompson", goal: "Fat Loss + Tone", adherence: 79, streak: 4,
    lastSeen: "Yesterday", status: "on-track", accentColor: C.blue, hrv: 48, sleep: 6.4,
    plan: { name: "Full Body 3x", week: 3, totalWeeks: 8 },
    alert: { type: "nutrition", msg: "Protein 38% below target this week" },
    trend: "stable",
  },
  {
    id: 3, name: "Devon Richards", goal: "Powerlifting", adherence: 97, streak: 22,
    lastSeen: "2h ago", status: "elite", accentColor: C.orange, hrv: 38, sleep: 5.8,
    plan: { name: "Conjugate Method", week: 9, totalWeeks: 16 },
    alert: { type: "deload", msg: "HRV dropped 24% — recommend deload" },
    trend: "warning",
  },
  {
    id: 4, name: "Priya Sharma", goal: "General Fitness", adherence: 58, streak: 0,
    lastSeen: "5 days ago", status: "at-risk", accentColor: C.red, hrv: 0, sleep: 0,
    plan: null,
    alert: { type: "missed", msg: "Missed 3 sessions — re-engage" },
    trend: "down",
  },
];

// ── API ──────────────────────────────────────────────────────────
const callAI = async (system, prompt) => {
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: "claude-sonnet-4-20250514", max_tokens: 1000,
      system, messages: [{ role: "user", content: prompt }]
    })
  });
  const data = await res.json();
  return data.content?.[0]?.text || "";
};

// ── SCREEN: COMMAND CENTER (Trainer Home) ────────────────────────
const CommandCenter = ({ onSelectClient, onNav }) => {
  const [aiBriefing, setAiBriefing] = useState("");
  const [briefingLoading, setBriefingLoading] = useState(false);

  const generateBriefing = async () => {
    setBriefingLoading(true);
    const summary = CLIENTS.map(c =>
      `${c.name} — ${c.goal}, ${c.adherence}% adherence, ${c.streak}d streak, HRV: ${c.hrv}, Sleep: ${c.sleep}h${c.alert ? `, ALERT: ${c.alert.msg}` : ""}`
    ).join("\n");
    const txt = await callAI(
      "You are VOLT AI, a strength coach's intelligent assistant. Generate a concise morning briefing for the trainer covering: priority client (most urgent), 2-3 specific actions for today, and one strategic insight. Be direct, no fluff. Format as 3 short labeled paragraphs.",
      `Today is Monday. Generate the trainer's morning briefing based on this client roster:\n\n${summary}`
    ).catch(() => "Daily briefing unavailable. Check connection.");
    setAiBriefing(txt);
    setBriefingLoading(false);
  };

  useEffect(() => { generateBriefing(); }, []);

  const alerts = CLIENTS.filter(c => c.alert);
  const elite = CLIENTS.filter(c => c.status === "elite");

  return (
    <div style={{ padding: "0 0 100px" }}>
      {/* Header */}
      <div style={{ padding: "20px 20px 12px" }}>
        <div style={{ color: C.gray, fontSize: 11, letterSpacing: 1.5, textTransform: "uppercase" }}>Monday · Apr 20</div>
        <div style={{ color: C.white, fontFamily: "'Bebas Neue', sans-serif", fontSize: 32, letterSpacing: 1.5, lineHeight: 1 }}>
          COMMAND<br /><span style={{ color: C.volt }}>CENTER</span>
        </div>
      </div>

      {/* AI Daily Briefing */}
      <div style={{ padding: "0 20px 16px" }}>
        <div style={{
          background: `linear-gradient(135deg, #0c1500, #0f1c00)`,
          border: `1px solid ${C.volt}44`, borderRadius: 16, padding: 16, position: "relative", overflow: "hidden",
        }}>
          <div style={{ position: "absolute", top: -30, right: -30, width: 120, height: 120, background: C.voltGlow, borderRadius: "50%", filter: "blur(40px)" }} />
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12, position: "relative" }}>
            <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
              <span style={{ fontSize: 16 }}>⚡</span>
              <span style={{ color: C.volt, fontSize: 12, fontWeight: 700, letterSpacing: 0.5 }}>VOLT AI MORNING BRIEFING</span>
            </div>
            <button onClick={generateBriefing} style={{
              background: "none", border: `1px solid ${C.volt}44`, borderRadius: 6,
              color: C.volt, fontSize: 11, padding: "3px 8px", cursor: "pointer",
            }}>{briefingLoading ? "..." : "↺"}</button>
          </div>
          <div style={{ color: C.voltDim, fontSize: 12, lineHeight: 1.7, whiteSpace: "pre-wrap", maxHeight: 200, overflowY: "auto", position: "relative" }}>
            {briefingLoading ? "Analyzing roster..." : aiBriefing}
          </div>
        </div>
      </div>

      {/* Quick Stats */}
      <div style={{ padding: "0 20px 16px", display: "flex", gap: 8 }}>
        <StatTile label="Clients" value={CLIENTS.length} sub="active" accent={C.volt} />
        <StatTile label="Alerts" value={alerts.length} sub="need attention" accent={alerts.length > 0 ? C.red : C.gray} />
        <StatTile label="Elite" value={elite.length} sub="peak form" accent={C.orange} />
      </div>

      {/* AUTO-REGULATION ALERTS - Predictive Coaching */}
      {alerts.length > 0 && (
        <div style={{ padding: "0 20px 16px" }}>
          <SectionLabel action={`${alerts.length} alerts`} actionColor={C.red}>⚡ Auto-Regulation Alerts</SectionLabel>
          {alerts.map((c, i) => {
            const alertColor = c.alert.type === "deload" ? C.orange : c.alert.type === "missed" ? C.red : C.blue;
            return (
              <Card key={i} accent={`${alertColor}55`} glow={`${alertColor}10`} onClick={() => onSelectClient(c)} style={{ marginBottom: 8, padding: 14 }}>
                <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
                  <Avatar name={c.name} size={36} color={alertColor} status="alert" />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                      <span style={{ color: C.white, fontSize: 13, fontWeight: 700 }}>{c.name}</span>
                      <Tag color={alertColor} size="sm">{c.alert.type}</Tag>
                    </div>
                    <div style={{ color: alertColor, fontSize: 11, marginTop: 3, lineHeight: 1.4 }}>⚠ {c.alert.msg}</div>
                    <div style={{ display: "flex", gap: 8, marginTop: 6 }}>
                      <button style={{ background: alertColor, border: "none", borderRadius: 6, color: "#000", fontSize: 10, fontWeight: 700, padding: "3px 10px", cursor: "pointer", letterSpacing: 0.5 }}>RESOLVE</button>
                      <button style={{ background: "none", border: `1px solid ${C.border}`, borderRadius: 6, color: C.gray, fontSize: 10, padding: "3px 10px", cursor: "pointer" }}>SNOOZE</button>
                    </div>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* PENDING APPROVALS - AI Auto-Progressive Overload */}
      <div style={{ padding: "0 20px 16px" }}>
        <SectionLabel action="View all">⚡ Pending AI Approvals</SectionLabel>
        {[
          { client: "Marcus Johnson", change: "Bench: 205 → 210 lbs (3×8)", reason: "All sets RPE ≤8, ready for progression", color: C.volt },
          { client: "Keisha Thompson", change: "Hip Thrust: 135 → 145 lbs", reason: "Last 2 sessions completed RPE 7", color: C.blue },
          { client: "Devon Richards", change: "Insert deload week (50% volume)", reason: "HRV trending down, CNS fatigue indicators", color: C.orange },
        ].map((a, i) => (
          <Card key={i} style={{ marginBottom: 8, padding: 12 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 6 }}>
              <div>
                <div style={{ color: C.white, fontSize: 13, fontWeight: 700 }}>{a.client}</div>
                <div style={{ color: a.color, fontSize: 12, marginTop: 2 }}>{a.change}</div>
                <div style={{ color: C.gray, fontSize: 11, marginTop: 4, fontStyle: "italic" }}>{a.reason}</div>
              </div>
            </div>
            <div style={{ display: "flex", gap: 6, marginTop: 8 }}>
              <button style={{ flex: 1, background: a.color, border: "none", borderRadius: 6, color: "#000", fontSize: 11, fontWeight: 700, padding: "6px 0", cursor: "pointer" }}>✓ APPROVE & PUSH</button>
              <button style={{ background: "none", border: `1px solid ${C.border}`, borderRadius: 6, color: C.gray, fontSize: 11, padding: "6px 12px", cursor: "pointer" }}>EDIT</button>
              <button style={{ background: "none", border: `1px solid ${C.border}`, borderRadius: 6, color: C.gray, fontSize: 11, padding: "6px 10px", cursor: "pointer" }}>✕</button>
            </div>
          </Card>
        ))}
      </div>

      {/* QUICK ACTIONS */}
      <div style={{ padding: "0 20px" }}>
        <SectionLabel>Quick Actions</SectionLabel>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
          {[
            { label: "Broadcast", icon: "📢", color: C.purple, screen: "broadcast" },
            { label: "Form Audit", icon: "🎥", color: C.blue, screen: "formaudit" },
            { label: "Roster", icon: "👥", color: C.volt, screen: "roster" },
            { label: "Add Client", icon: "+", color: C.green, screen: "add" },
          ].map(a => (
            <button key={a.label} onClick={() => onNav(a.screen)} style={{
              background: C.surface, border: `1px solid ${a.color}33`, borderRadius: 12,
              padding: "14px 12px", cursor: "pointer", display: "flex", alignItems: "center", gap: 10,
              fontFamily: "'DM Sans', sans-serif",
            }}>
              <div style={{ fontSize: 22 }}>{a.icon}</div>
              <div style={{ color: a.color, fontSize: 13, fontWeight: 700, textAlign: "left" }}>{a.label}</div>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};

// ── SCREEN: ROSTER ───────────────────────────────────────────────
const RosterScreen = ({ onSelectClient, onAdd }) => (
  <div style={{ padding: "0 0 100px" }}>
    <div style={{ padding: "20px 20px 16px" }}>
      <div style={{ color: C.gray, fontSize: 11, letterSpacing: 1.5, textTransform: "uppercase" }}>VOLT Trainer</div>
      <div style={{ color: C.white, fontFamily: "'Bebas Neue', sans-serif", fontSize: 32, letterSpacing: 1.5, lineHeight: 1 }}>
        CLIENT<br /><span style={{ color: C.volt }}>ROSTER</span>
      </div>
    </div>
    <div style={{ padding: "0 20px" }}>
      {CLIENTS.map(c => (
        <Card key={c.id} onClick={() => onSelectClient(c)} style={{ marginBottom: 10, padding: 14, position: "relative", overflow: "hidden" }}>
          <div style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: 3, background: c.accentColor }} />
          <div style={{ paddingLeft: 8 }}>
            <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
              <Avatar name={c.name} size={42} color={c.accentColor} status={c.alert ? "alert" : "online"} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <span style={{ color: C.white, fontSize: 14, fontWeight: 700 }}>{c.name}</span>
                  <Tag color={c.status === "at-risk" ? C.red : c.status === "elite" ? C.orange : c.accentColor} size="sm">
                    {c.status === "at-risk" ? "At Risk" : c.status === "elite" ? "Elite" : "Active"}
                  </Tag>
                </div>
                <div style={{ color: C.gray, fontSize: 11, marginTop: 2 }}>{c.goal} · Last: {c.lastSeen}</div>
              </div>
            </div>
            {c.alert && (
              <div style={{
                marginTop: 10, padding: "6px 10px",
                background: C.redGlow, border: `1px solid ${C.red}33`, borderRadius: 6,
                color: C.red, fontSize: 11,
              }}>⚠ {c.alert.msg}</div>
            )}
            <div style={{ marginTop: 10 }}>
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 4 }}>
                <span style={{ color: C.gray, fontSize: 10 }}>Adherence</span>
                <span style={{ color: c.adherence >= 80 ? C.volt : C.orange, fontSize: 10, fontWeight: 700 }}>{c.adherence}%</span>
              </div>
              <Bar pct={c.adherence / 100} color={c.adherence >= 80 ? C.volt : C.orange} height={3} />
            </div>
            <div style={{ display: "flex", gap: 12, marginTop: 8 }}>
              <span style={{ color: C.gray, fontSize: 10 }}>🔥 {c.streak}d</span>
              {c.hrv > 0 && <span style={{ color: c.hrv >= 50 ? C.green : C.orange, fontSize: 10 }}>♥ HRV {c.hrv}</span>}
              {c.sleep > 0 && <span style={{ color: c.sleep >= 7 ? C.green : C.orange, fontSize: 10 }}>💤 {c.sleep}h</span>}
            </div>
          </div>
        </Card>
      ))}
      <button onClick={onAdd} style={{
        width: "100%", background: "none", border: `1.5px dashed ${C.borderLight}`,
        borderRadius: 16, padding: 18, color: C.gray, fontSize: 14, fontWeight: 600,
        cursor: "pointer", fontFamily: "'DM Sans', sans-serif",
      }}>+ Add New Client</button>
    </div>
  </div>
);

// ── SCREEN: CLIENT DEEP DIVE (with biometrics + nutrition) ──────
const ClientDetailScreen = ({ client, onBack, onNav }) => {
  const [tab, setTab] = useState("overview");
  const [aiInsight, setAiInsight] = useState("");
  const [insightLoading, setInsightLoading] = useState(false);

  const refreshInsight = async () => {
    setInsightLoading(true);
    const txt = await callAI(
      "You are VOLT AI. Analyze client data and provide a 2-3 sentence sharp coaching insight. Cite specific numbers. No fluff.",
      `Client: ${client.name}\nGoal: ${client.goal}\nAdherence: ${client.adherence}%\nHRV: ${client.hrv}\nSleep: ${client.sleep}h\nAlert: ${client.alert?.msg || "None"}`
    ).catch(() => "Analysis unavailable.");
    setAiInsight(txt);
    setInsightLoading(false);
  };

  useEffect(() => { refreshInsight(); }, []);

  return (
    <div style={{ padding: "0 0 100px" }}>
      <div style={{ padding: "14px 20px 16px", borderBottom: `1px solid ${C.border}` }}>
        <button onClick={onBack} style={{ background: "none", border: "none", color: C.volt, fontSize: 13, fontWeight: 700, cursor: "pointer", marginBottom: 12 }}>← Back</button>
        <div style={{ display: "flex", gap: 14, alignItems: "center" }}>
          <Avatar name={client.name} size={56} color={client.accentColor} status={client.alert ? "alert" : "online"} />
          <div style={{ flex: 1 }}>
            <div style={{ display: "flex", gap: 6, marginBottom: 4 }}>
              <Tag color={client.accentColor} size="sm">{client.status}</Tag>
              {client.streak > 14 && <Tag color={C.orange} size="sm">🔥 HOT</Tag>}
            </div>
            <div style={{ color: C.white, fontFamily: "'Bebas Neue', sans-serif", fontSize: 22, letterSpacing: 0.5 }}>{client.name}</div>
            <div style={{ color: C.gray, fontSize: 12 }}>{client.goal}</div>
          </div>
          <button style={{ background: C.volt, border: "none", borderRadius: 10, padding: "8px 12px", color: "#000", fontFamily: "'Bebas Neue', sans-serif", fontSize: 13, letterSpacing: 1, cursor: "pointer" }}>MSG</button>
        </div>
      </div>

      <div style={{ padding: "12px 20px", display: "flex", gap: 4, overflowX: "auto" }}>
        {["overview", "biometrics", "nutrition", "plan"].map(t => (
          <button key={t} onClick={() => setTab(t)} style={{
            background: tab === t ? C.volt : C.surface, border: `1px solid ${tab === t ? C.volt : C.border}`,
            color: tab === t ? "#000" : C.gray, borderRadius: 8, padding: "6px 12px",
            fontSize: 11, fontWeight: 700, cursor: "pointer", textTransform: "capitalize", flexShrink: 0,
          }}>{t}</button>
        ))}
      </div>

      <div style={{ padding: "0 20px" }}>
        {tab === "overview" && (
          <div>
            {/* AI Insight */}
            <div style={{ background: `linear-gradient(135deg, #0c1500, #0f1c00)`, border: `1px solid ${C.volt}33`, borderRadius: 14, padding: 16, marginBottom: 14 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
                <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                  <span style={{ fontSize: 16 }}>⚡</span>
                  <span style={{ color: C.volt, fontSize: 12, fontWeight: 700 }}>VOLT AI Insight</span>
                </div>
                <button onClick={refreshInsight} style={{ background: "none", border: `1px solid ${C.volt}44`, borderRadius: 6, color: C.volt, fontSize: 11, padding: "3px 8px", cursor: "pointer" }}>{insightLoading ? "..." : "↺"}</button>
              </div>
              <div style={{ color: C.voltDim, fontSize: 12, lineHeight: 1.6 }}>{insightLoading ? "Analyzing..." : aiInsight}</div>
            </div>

            <div style={{ display: "flex", gap: 8, marginBottom: 14 }}>
              <StatTile label="Adherence" value={`${client.adherence}%`} accent={C.volt} />
              <StatTile label="Streak" value={`${client.streak}d`} accent={C.orange} />
              <StatTile label="Plan Wk" value={client.plan?.week || "—"} sub={client.plan ? `of ${client.plan.totalWeeks}` : "no plan"} />
            </div>

            {/* Quick action: Plan Manager */}
            <button onClick={() => onNav("planmanager", client)} style={{
              width: "100%", background: C.volt, border: "none", borderRadius: 12,
              padding: "14px 0", color: "#000", fontFamily: "'Bebas Neue', sans-serif",
              fontSize: 16, letterSpacing: 1.5, cursor: "pointer", marginBottom: 8,
            }}>OPEN PLAN MANAGER →</button>
          </div>
        )}

        {tab === "biometrics" && (
          <div>
            <SectionLabel action="Sync Now">⚡ Wearable Data</SectionLabel>
            <div style={{ display: "flex", gap: 6, marginBottom: 14 }}>
              {["Apple Watch", "WHOOP", "Garmin"].map((d, i) => (
                <div key={d} style={{
                  flex: 1, background: i === 0 ? C.greenGlow : C.surface,
                  border: `1px solid ${i === 0 ? C.green : C.border}`,
                  borderRadius: 10, padding: "8px 4px", textAlign: "center",
                }}>
                  <div style={{ color: i === 0 ? C.green : C.gray, fontSize: 10, fontWeight: 700 }}>{d}</div>
                  <div style={{ color: i === 0 ? C.green : C.gray, fontSize: 9 }}>{i === 0 ? "● Synced" : "Connect"}</div>
                </div>
              ))}
            </div>

            <div style={{ display: "flex", gap: 8, marginBottom: 14 }}>
              <StatTile label="HRV" value={client.hrv} sub="ms (7-day avg)" accent={client.hrv >= 50 ? C.green : C.orange} icon="♥" />
              <StatTile label="Sleep" value={`${client.sleep}h`} sub="last night" accent={client.sleep >= 7 ? C.green : C.orange} icon="💤" />
              <StatTile label="RHR" value="62" sub="bpm" accent={C.green} />
            </div>

            <SectionLabel>Recovery Trend (7 Days)</SectionLabel>
            <Card style={{ marginBottom: 14 }}>
              <div style={{ display: "flex", alignItems: "flex-end", gap: 6, height: 80, marginBottom: 8 }}>
                {[58, 62, 55, 60, 65, 48, client.hrv].map((v, i) => (
                  <div key={i} style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", gap: 4 }}>
                    <div style={{
                      width: "100%", height: (v / 80) * 80, borderRadius: 3,
                      background: v >= 50 ? `linear-gradient(180deg, ${C.green}, ${C.green}66)` : `linear-gradient(180deg, ${C.orange}, ${C.orange}66)`,
                    }} />
                    <div style={{ color: C.gray, fontSize: 9 }}>{["M","T","W","T","F","S","S"][i]}</div>
                  </div>
                ))}
              </div>
              <div style={{ color: C.gray, fontSize: 11 }}>
                {client.hrv >= 50 ? "Recovery green — ready for high intensity" : "⚠ HRV trending below baseline — consider deload"}
              </div>
            </Card>

            <SectionLabel>Performance Correlation</SectionLabel>
            <Card>
              <div style={{ color: C.voltDim, fontSize: 12, lineHeight: 1.6 }}>
                ⚡ When sleep ≥7h, {client.name.split(" ")[0]}'s lift performance is +18% on average. Today's reading suggests reducing intensity by 10–15% if proceeding.
              </div>
            </Card>
          </div>
        )}

        {tab === "nutrition" && (
          <div>
            <SectionLabel action="View Log">⚡ Today's Macros</SectionLabel>
            <div style={{ display: "flex", gap: 8, marginBottom: 14 }}>
              {[
                { label: "Protein", current: 98, target: 165, color: C.volt, unit: "g" },
                { label: "Carbs", current: 245, target: 280, color: C.blue, unit: "g" },
                { label: "Fat", current: 62, target: 75, color: C.orange, unit: "g" },
              ].map(m => (
                <Card key={m.label} style={{ flex: 1, padding: 12 }}>
                  <div style={{ color: C.gray, fontSize: 10, letterSpacing: 1.2, textTransform: "uppercase", marginBottom: 6 }}>{m.label}</div>
                  <div style={{ display: "flex", alignItems: "baseline", gap: 3, marginBottom: 6 }}>
                    <span style={{ color: m.color, fontFamily: "'Bebas Neue', sans-serif", fontSize: 22 }}>{m.current}</span>
                    <span style={{ color: C.gray, fontSize: 11 }}>/ {m.target}{m.unit}</span>
                  </div>
                  <Bar pct={m.current / m.target} color={m.color} height={4} />
                </Card>
              ))}
            </div>

            {client.alert?.type === "nutrition" && (
              <Card accent={`${C.red}55`} glow={`${C.red}10`} style={{ marginBottom: 14 }}>
                <div style={{ display: "flex", gap: 8 }}>
                  <span style={{ fontSize: 14 }}>⚠</span>
                  <div>
                    <div style={{ color: C.red, fontSize: 12, fontWeight: 700, marginBottom: 4 }}>Nutrition Alert</div>
                    <div style={{ color: C.gray, fontSize: 11, lineHeight: 1.5 }}>
                      Protein intake is 38% below target. This may compromise muscle recovery and hypertrophy goals. Consider sending a check-in.
                    </div>
                  </div>
                </div>
              </Card>
            )}

            <SectionLabel action="View All">Recent Meals (AI Logged)</SectionLabel>
            {[
              { meal: "Chicken bowl", time: "12:45 PM", protein: 42, calories: 580 },
              { meal: "Protein shake + banana", time: "8:30 AM", protein: 28, calories: 320 },
              { meal: "Eggs + toast", time: "7:00 AM", protein: 22, calories: 410 },
            ].map((m, i) => (
              <Card key={i} style={{ marginBottom: 6, padding: "10px 12px" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <div>
                    <div style={{ color: C.white, fontSize: 12, fontWeight: 700 }}>📷 {m.meal}</div>
                    <div style={{ color: C.gray, fontSize: 10 }}>{m.time}</div>
                  </div>
                  <div style={{ textAlign: "right" }}>
                    <div style={{ color: C.volt, fontSize: 11, fontWeight: 700 }}>{m.protein}g protein</div>
                    <div style={{ color: C.gray, fontSize: 10 }}>{m.calories} cal</div>
                  </div>
                </div>
              </Card>
            ))}
          </div>
        )}

        {tab === "plan" && (
          <div>
            <Card glow={C.voltGlow} style={{ marginBottom: 14 }}>
              <Tag color={C.volt}>ACTIVE</Tag>
              <div style={{ color: C.white, fontFamily: "'Bebas Neue', sans-serif", fontSize: 22, marginTop: 6 }}>{client.plan?.name || "No Active Plan"}</div>
              {client.plan && (
                <>
                  <div style={{ color: C.gray, fontSize: 12, marginBottom: 10 }}>Week {client.plan.week} of {client.plan.totalWeeks}</div>
                  <Bar pct={client.plan.week / client.plan.totalWeeks} height={5} />
                </>
              )}
            </Card>
            <button onClick={() => onNav("planmanager", client)} style={{
              width: "100%", background: C.volt, border: "none", borderRadius: 12,
              padding: "14px 0", color: "#000", fontFamily: "'Bebas Neue', sans-serif",
              fontSize: 16, letterSpacing: 1.5, cursor: "pointer",
            }}>OPEN PLAN MANAGER →</button>
          </div>
        )}
      </div>
    </div>
  );
};

// ── SCREEN: FORM AUDIT (AI Video Pre-Report) ─────────────────────
const FormAuditScreen = ({ onBack }) => {
  const [analyzing, setAnalyzing] = useState(false);
  const [report, setReport] = useState(null);
  const [selectedClient, setSelectedClient] = useState(null);

  const runAudit = async (client) => {
    setSelectedClient(client);
    setAnalyzing(true);
    setReport(null);
    const txt = await callAI(
      "You are VOLT AI form analysis engine. Generate a realistic mock form analysis report for a barbell back squat video. Include: 1) Tempo analysis, 2) Bar path tracking, 3) Depth assessment, 4) 2-3 specific cues to address, 5) Confidence score 0-100. Be technical and specific like a strength coach reviewing video. Format with clear labels.",
      `Generate form audit pre-report for ${client.name} on barbell back squat. Make it realistic — find 2-3 actual issues a real lifter might have.`
    ).catch(() => "Analysis failed. Try again.");
    setReport(txt);
    setAnalyzing(false);
  };

  return (
    <div style={{ padding: "0 0 100px" }}>
      <div style={{ padding: "14px 20px 16px", borderBottom: `1px solid ${C.border}` }}>
        <button onClick={onBack} style={{ background: "none", border: "none", color: C.volt, fontSize: 13, fontWeight: 700, cursor: "pointer", marginBottom: 10 }}>← Back</button>
        <div style={{ color: C.gray, fontSize: 11, letterSpacing: 1.5, textTransform: "uppercase" }}>Predictive Coaching</div>
        <div style={{ color: C.white, fontFamily: "'Bebas Neue', sans-serif", fontSize: 28, letterSpacing: 1 }}>
          AI <span style={{ color: C.blue }}>FORM AUDIT</span>
        </div>
      </div>

      <div style={{ padding: "16px 20px" }}>
        {!selectedClient && (
          <div>
            <Card glow={C.blueGlow} accent={`${C.blue}33`} style={{ marginBottom: 16 }}>
              <div style={{ color: C.blue, fontSize: 12, fontWeight: 700, marginBottom: 8 }}>🎥 How Form Audit Works</div>
              <div style={{ color: C.gray, fontSize: 12, lineHeight: 1.6 }}>
                Clients upload lift videos. VOLT AI analyzes bar path, tempo, depth, and joint angles, generating a pre-report. You add the human touch and approve corrections. Saves 5–10 minutes per review.
              </div>
            </Card>

            <SectionLabel>📥 Pending Uploads (3)</SectionLabel>
            {CLIENTS.slice(0, 3).map(c => (
              <Card key={c.id} onClick={() => runAudit(c)} style={{ marginBottom: 8, padding: 14 }}>
                <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
                  <div style={{
                    width: 60, height: 60, borderRadius: 8,
                    background: `linear-gradient(135deg, ${c.accentColor}33, ${c.accentColor}11)`,
                    border: `1px solid ${c.accentColor}44`,
                    display: "flex", alignItems: "center", justifyContent: "center", fontSize: 22, flexShrink: 0,
                  }}>▶</div>
                  <div style={{ flex: 1 }}>
                    <div style={{ color: C.white, fontSize: 13, fontWeight: 700 }}>{c.name}</div>
                    <div style={{ color: C.gray, fontSize: 11, marginTop: 2 }}>Back Squat 225×5 · 0:24</div>
                    <div style={{ color: C.blue, fontSize: 10, marginTop: 4 }}>Uploaded 12 min ago</div>
                  </div>
                  <Tag color={C.blue}>AUDIT</Tag>
                </div>
              </Card>
            ))}
          </div>
        )}

        {selectedClient && (
          <div>
            <Card style={{ marginBottom: 14, padding: 12 }}>
              <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
                <Avatar name={selectedClient.name} size={36} color={selectedClient.accentColor} />
                <div style={{ flex: 1 }}>
                  <div style={{ color: C.white, fontSize: 13, fontWeight: 700 }}>{selectedClient.name}</div>
                  <div style={{ color: C.gray, fontSize: 11 }}>Back Squat · 225 lbs × 5 reps</div>
                </div>
                <button onClick={() => { setSelectedClient(null); setReport(null); }} style={{ background: "none", border: "none", color: C.gray, fontSize: 18, cursor: "pointer" }}>✕</button>
              </div>
            </Card>

            {/* Mock video */}
            <div style={{
              width: "100%", aspectRatio: "16/9", background: `linear-gradient(135deg, #1a1a20, #0e0e12)`,
              border: `1px solid ${C.border}`, borderRadius: 12,
              display: "flex", alignItems: "center", justifyContent: "center", marginBottom: 14, position: "relative",
            }}>
              <div style={{ fontSize: 48, color: C.blue }}>▶</div>
              {analyzing && (
                <div style={{ position: "absolute", top: 8, right: 8, background: C.bg, border: `1px solid ${C.blue}`, borderRadius: 6, padding: "4px 8px", display: "flex", gap: 4, alignItems: "center" }}>
                  <div style={{ width: 6, height: 6, borderRadius: "50%", background: C.blue, animation: "pulse 1s infinite" }} />
                  <span style={{ color: C.blue, fontSize: 10, fontWeight: 700 }}>ANALYZING</span>
                </div>
              )}
            </div>

            {analyzing && (
              <div style={{ textAlign: "center", padding: "20px 0" }}>
                <div style={{ color: C.blue, fontFamily: "'Bebas Neue', sans-serif", fontSize: 18, letterSpacing: 1.5 }}>ANALYZING FRAMES...</div>
                <div style={{ display: "flex", gap: 6, justifyContent: "center", marginTop: 10 }}>
                  {[0,1,2,3].map(i => <div key={i} style={{ width: 7, height: 7, borderRadius: "50%", background: C.blue, animation: `pulse 1s ${i*0.15}s infinite` }} />)}
                </div>
              </div>
            )}

            {report && (
              <div>
                <Card glow={C.blueGlow} accent={`${C.blue}33`} style={{ marginBottom: 12 }}>
                  <div style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 8 }}>
                    <span style={{ fontSize: 16 }}>⚡</span>
                    <span style={{ color: C.blue, fontSize: 12, fontWeight: 700 }}>VOLT AI FORM PRE-REPORT</span>
                  </div>
                  <div style={{ color: "#a8c4ff", fontSize: 12, lineHeight: 1.7, whiteSpace: "pre-wrap", maxHeight: 320, overflowY: "auto" }}>{report}</div>
                </Card>
                <div style={{ display: "flex", gap: 8 }}>
                  <button style={{ flex: 1, background: "none", border: `1px solid ${C.border}`, borderRadius: 10, padding: "12px 0", color: C.gray, fontSize: 13, cursor: "pointer" }}>EDIT NOTES</button>
                  <button style={{ flex: 2, background: C.blue, border: "none", borderRadius: 10, padding: "12px 0", color: "#000", fontFamily: "'Bebas Neue', sans-serif", fontSize: 15, letterSpacing: 1, cursor: "pointer" }}>SEND TO CLIENT →</button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

// ── SCREEN: BROADCAST CHANNEL ────────────────────────────────────
const BroadcastScreen = ({ onBack }) => {
  const [tab, setTab] = useState("compose");
  const [message, setMessage] = useState("");
  const [aiLoading, setAiLoading] = useState(false);
  const [audience, setAudience] = useState("all");
  const [sent, setSent] = useState(false);

  const draftAI = async () => {
    setAiLoading(true);
    const txt = await callAI(
      "You are a strength coach writing a daily broadcast tip to all clients. Be punchy, motivating, evidence-based, 2-3 sentences max. No emojis unless essential.",
      "Write a Monday morning broadcast tip about consistency and showing up, even on low energy days."
    ).catch(() => "");
    setMessage(txt);
    setAiLoading(false);
  };

  const broadcasts = [
    { msg: "Consistency beats intensity. Show up Monday — even at 70% — to keep momentum.", recipients: 12, opens: 9, replies: 3, time: "Today, 6:00 AM" },
    { msg: "Reminder: Sleep is your most underrated training tool. Aim for 7+ tonight.", recipients: 12, opens: 11, replies: 5, time: "Sun, 9:30 PM" },
    { msg: "🎥 New mobility flow drop — 8 min daily routine. Check your library.", recipients: 12, opens: 12, replies: 7, time: "Sat, 10:00 AM" },
  ];

  return (
    <div style={{ padding: "0 0 100px" }}>
      <div style={{ padding: "14px 20px 16px", borderBottom: `1px solid ${C.border}` }}>
        <button onClick={onBack} style={{ background: "none", border: "none", color: C.volt, fontSize: 13, fontWeight: 700, cursor: "pointer", marginBottom: 10 }}>← Back</button>
        <div style={{ color: C.gray, fontSize: 11, letterSpacing: 1.5, textTransform: "uppercase" }}>Community</div>
        <div style={{ color: C.white, fontFamily: "'Bebas Neue', sans-serif", fontSize: 28, letterSpacing: 1 }}>
          📢 <span style={{ color: C.purple }}>BROADCAST</span>
        </div>
      </div>

      <div style={{ padding: "12px 20px", display: "flex", gap: 6 }}>
        {["compose", "history"].map(t => (
          <button key={t} onClick={() => setTab(t)} style={{
            background: tab === t ? C.purple : C.surface, border: `1px solid ${tab === t ? C.purple : C.border}`,
            color: tab === t ? "#fff" : C.gray, borderRadius: 8, padding: "6px 14px",
            fontSize: 12, fontWeight: 700, cursor: "pointer", textTransform: "capitalize",
          }}>{t}</button>
        ))}
      </div>

      <div style={{ padding: "0 20px" }}>
        {tab === "compose" && !sent && (
          <div>
            <SectionLabel>Audience</SectionLabel>
            <div style={{ display: "flex", gap: 6, marginBottom: 16 }}>
              {[
                { id: "all", label: "All Clients", count: CLIENTS.length },
                { id: "active", label: "Active", count: 3 },
                { id: "atrisk", label: "At Risk", count: 1 },
              ].map(a => (
                <button key={a.id} onClick={() => setAudience(a.id)} style={{
                  flex: 1, background: audience === a.id ? `${C.purple}22` : C.surface,
                  border: `1px solid ${audience === a.id ? C.purple : C.border}`,
                  color: audience === a.id ? C.purple : C.gray,
                  borderRadius: 10, padding: "8px 4px", fontSize: 11, fontWeight: 700, cursor: "pointer",
                }}>
                  {a.label}<br /><span style={{ fontSize: 14, fontFamily: "'Bebas Neue', sans-serif" }}>{a.count}</span>
                </button>
              ))}
            </div>

            <SectionLabel action={aiLoading ? "Generating..." : "✨ AI Draft"} actionColor={C.purple}>Message</SectionLabel>
            <div onClick={draftAI} style={{ cursor: aiLoading ? "wait" : "pointer", display: "inline-block", width: "100%" }}>
              <textarea
                value={message}
                onChange={e => setMessage(e.target.value)}
                placeholder="Write your broadcast or tap ✨ AI Draft above..."
                rows={5}
                style={{
                  width: "100%", background: C.surface, border: `1px solid ${C.border}`,
                  borderRadius: 12, padding: "12px 14px", color: C.white, fontSize: 13,
                  fontFamily: "'DM Sans', sans-serif", outline: "none", resize: "none", marginBottom: 12,
                  cursor: "text",
                }}
              />
            </div>

            <SectionLabel>Add Media (optional)</SectionLabel>
            <div style={{ display: "flex", gap: 6, marginBottom: 16 }}>
              {[
                { icon: "🎥", label: "Video" },
                { icon: "📸", label: "Photo" },
                { icon: "📄", label: "PDF" },
              ].map(m => (
                <button key={m.label} style={{
                  flex: 1, background: C.surface, border: `1px solid ${C.border}`,
                  borderRadius: 10, padding: "10px 4px", color: C.gray, fontSize: 11, cursor: "pointer",
                }}>
                  <div style={{ fontSize: 18 }}>{m.icon}</div>
                  {m.label}
                </button>
              ))}
            </div>

            <button onClick={() => message.trim() && setSent(true)} style={{
              width: "100%", background: message.trim() ? C.purple : C.surface,
              border: `1px solid ${message.trim() ? C.purple : C.border}`,
              borderRadius: 12, padding: "14px 0",
              color: message.trim() ? "#fff" : C.gray,
              fontFamily: "'Bebas Neue', sans-serif", fontSize: 17, letterSpacing: 1.5, cursor: "pointer",
            }}>📢 BROADCAST TO {audience === "all" ? CLIENTS.length : audience === "active" ? 3 : 1} CLIENTS</button>
          </div>
        )}

        {tab === "compose" && sent && (
          <div style={{ textAlign: "center", padding: "30px 0" }}>
            <div style={{ fontSize: 48, marginBottom: 12 }}>✅</div>
            <div style={{ color: C.purple, fontFamily: "'Bebas Neue', sans-serif", fontSize: 24, letterSpacing: 2 }}>BROADCAST SENT!</div>
            <div style={{ color: C.gray, fontSize: 13, marginTop: 8 }}>Delivered to {audience === "all" ? CLIENTS.length : audience === "active" ? 3 : 1} clients</div>
            <button onClick={() => { setSent(false); setMessage(""); setTab("history"); }} style={{
              marginTop: 20, background: "none", border: `1px solid ${C.border}`,
              borderRadius: 10, padding: "10px 20px", color: C.gray, fontSize: 13, cursor: "pointer",
            }}>View History</button>
          </div>
        )}

        {tab === "history" && (
          <div>
            <SectionLabel>Recent Broadcasts</SectionLabel>
            {broadcasts.map((b, i) => (
              <Card key={i} style={{ marginBottom: 8, padding: 14 }}>
                <div style={{ color: C.white, fontSize: 13, lineHeight: 1.5, marginBottom: 8 }}>{b.msg}</div>
                <div style={{ display: "flex", gap: 12, marginBottom: 6 }}>
                  <span style={{ color: C.gray, fontSize: 10 }}>👥 {b.recipients} sent</span>
                  <span style={{ color: C.green, fontSize: 10 }}>👁 {b.opens} opens</span>
                  <span style={{ color: C.purple, fontSize: 10 }}>💬 {b.replies} replies</span>
                </div>
                <div style={{ color: C.gray, fontSize: 10 }}>{b.time}</div>
              </Card>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

// ── SCREEN: PLAN MANAGER (AI Modify + Push) ─────────────────────
const PlanManagerScreen = ({ client, onBack }) => {
  const [tab, setTab] = useState("modify");
  const [aiLoading, setAiLoading] = useState(false);
  const [aiSuggestions, setAiSuggestions] = useState("");
  const [pushed, setPushed] = useState(false);

  const getAISuggestions = async () => {
    setAiLoading(true);
    const txt = await callAI(
      "You are VOLT AI. Analyze training data and suggest specific program modifications. Cite the data, explain why, give exact changes.",
      `Client: ${client.name}, Goal: ${client.goal}, Plan: ${client.plan?.name}, Week ${client.plan?.week}/${client.plan?.totalWeeks}, Adherence: ${client.adherence}%, HRV: ${client.hrv}, Sleep: ${client.sleep}h, Alert: ${client.alert?.msg || "none"}. Suggest 3-4 specific program adjustments.`
    ).catch(() => "Analysis unavailable.");
    setAiSuggestions(txt);
    setAiLoading(false);
  };

  return (
    <div style={{ padding: "0 0 100px" }}>
      <div style={{ padding: "14px 20px 16px", borderBottom: `1px solid ${C.border}` }}>
        <button onClick={onBack} style={{ background: "none", border: "none", color: C.volt, fontSize: 13, fontWeight: 700, cursor: "pointer", marginBottom: 10 }}>← Back</button>
        <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
          <Avatar name={client.name} size={42} color={client.accentColor} />
          <div>
            <div style={{ color: C.white, fontFamily: "'Bebas Neue', sans-serif", fontSize: 22 }}>{client.name}</div>
            <div style={{ color: C.gray, fontSize: 12 }}>Plan Manager</div>
          </div>
        </div>
      </div>

      <div style={{ padding: "12px 20px", display: "flex", gap: 6 }}>
        {["modify", "approve", "push"].map(t => (
          <button key={t} onClick={() => setTab(t)} style={{
            background: tab === t ? C.volt : C.surface, border: `1px solid ${tab === t ? C.volt : C.border}`,
            color: tab === t ? "#000" : C.gray, borderRadius: 8, padding: "6px 12px",
            fontSize: 11, fontWeight: 700, cursor: "pointer", textTransform: "capitalize",
          }}>{t === "modify" ? "AI Modify" : t === "approve" ? "Auto-Progression" : "Push Plan"}</button>
        ))}
      </div>

      <div style={{ padding: "0 20px" }}>
        {tab === "modify" && (
          <div>
            {!aiSuggestions && !aiLoading && (
              <div>
                <Card glow={C.voltGlow} accent={`${C.volt}33`} style={{ marginBottom: 16 }}>
                  <div style={{ color: C.voltDim, fontSize: 13, lineHeight: 1.6 }}>
                    ⚡ VOLT AI will cross-reference {client.name}'s progress, biometrics (HRV, sleep), and adherence to recommend precise program modifications.
                  </div>
                </Card>
                <button onClick={getAISuggestions} style={{
                  width: "100%", background: C.volt, border: "none", borderRadius: 12,
                  padding: 16, fontFamily: "'Bebas Neue', sans-serif", fontSize: 18, letterSpacing: 2, color: "#000", cursor: "pointer",
                }}>⚡ ANALYZE & SUGGEST</button>
              </div>
            )}
            {aiLoading && (
              <div style={{ textAlign: "center", padding: "40px 0" }}>
                <div style={{ color: C.volt, fontFamily: "'Bebas Neue', sans-serif", fontSize: 18, letterSpacing: 2 }}>ANALYZING...</div>
                <div style={{ display: "flex", gap: 6, justifyContent: "center", marginTop: 14 }}>
                  {[0,1,2,3].map(i => <div key={i} style={{ width: 7, height: 7, borderRadius: "50%", background: C.volt, animation: `pulse 1s ${i*0.15}s infinite` }} />)}
                </div>
              </div>
            )}
            {aiSuggestions && !aiLoading && (
              <div>
                <Card glow={C.voltGlow} accent={`${C.volt}33`} style={{ marginBottom: 12 }}>
                  <div style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 10 }}>
                    <span style={{ fontSize: 16 }}>⚡</span>
                    <span style={{ color: C.volt, fontSize: 12, fontWeight: 700 }}>VOLT AI RECOMMENDATIONS</span>
                  </div>
                  <div style={{ color: C.voltDim, fontSize: 12, lineHeight: 1.7, whiteSpace: "pre-wrap", maxHeight: 300, overflowY: "auto" }}>{aiSuggestions}</div>
                </Card>
                <button onClick={() => setTab("push")} style={{
                  width: "100%", background: C.volt, border: "none", borderRadius: 10,
                  padding: "12px 0", color: "#000", fontFamily: "'Bebas Neue', sans-serif",
                  fontSize: 16, letterSpacing: 1, cursor: "pointer",
                }}>APPLY & PUSH →</button>
              </div>
            )}
          </div>
        )}

        {tab === "approve" && (
          <div>
            <Card glow={C.voltGlow} accent={`${C.volt}33`} style={{ marginBottom: 14 }}>
              <div style={{ color: C.voltDim, fontSize: 12, lineHeight: 1.6 }}>
                ⚡ Based on last week's RPE data, VOLT AI proposes the following progressions. Approve to push to {client.name}'s next session.
              </div>
            </Card>
            {[
              { lift: "Bench Press", from: "205 lbs × 8", to: "210 lbs × 8", reason: "All sets RPE ≤8", confidence: 92 },
              { lift: "Squat", from: "275 lbs × 6", to: "285 lbs × 6", reason: "Bar speed maintained, RPE 7.5", confidence: 88 },
              { lift: "Pull-up", from: "BW × 8", to: "BW + 10 lbs × 8", reason: "Last 2 sessions hit top range", confidence: 95 },
              { lift: "OHP", from: "130 lbs × 5", to: "130 lbs × 6", reason: "Plateau — rep PR before weight PR", confidence: 78 },
            ].map((p, i) => (
              <Card key={i} style={{ marginBottom: 8, padding: 12 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 8 }}>
                  <div>
                    <div style={{ color: C.white, fontSize: 13, fontWeight: 700 }}>{p.lift}</div>
                    <div style={{ color: C.gray, fontSize: 11, marginTop: 2 }}>
                      <span style={{ color: C.gray }}>{p.from}</span>
                      <span style={{ color: C.volt, fontWeight: 700, margin: "0 6px" }}>→</span>
                      <span style={{ color: C.volt, fontWeight: 700 }}>{p.to}</span>
                    </div>
                    <div style={{ color: C.gray, fontSize: 10, marginTop: 4, fontStyle: "italic" }}>{p.reason}</div>
                  </div>
                  <div style={{ textAlign: "right" }}>
                    <div style={{ color: C.green, fontSize: 10, fontWeight: 700 }}>{p.confidence}%</div>
                    <div style={{ color: C.gray, fontSize: 9 }}>confidence</div>
                  </div>
                </div>
                <div style={{ display: "flex", gap: 6 }}>
                  <button style={{ flex: 1, background: C.volt, border: "none", borderRadius: 6, color: "#000", fontSize: 11, fontWeight: 700, padding: "6px 0", cursor: "pointer" }}>✓ APPROVE</button>
                  <button style={{ background: "none", border: `1px solid ${C.border}`, borderRadius: 6, color: C.gray, fontSize: 11, padding: "6px 12px", cursor: "pointer" }}>EDIT</button>
                  <button style={{ background: "none", border: `1px solid ${C.border}`, borderRadius: 6, color: C.gray, fontSize: 11, padding: "6px 10px", cursor: "pointer" }}>✕</button>
                </div>
              </Card>
            ))}
            <button style={{
              width: "100%", background: C.volt, border: "none", borderRadius: 12,
              padding: "14px 0", color: "#000", fontFamily: "'Bebas Neue', sans-serif",
              fontSize: 16, letterSpacing: 1.5, cursor: "pointer", marginTop: 8,
            }}>APPROVE ALL & PUSH ▶</button>
          </div>
        )}

        {tab === "push" && (
          <div>
            {!pushed ? (
              <div>
                <Card glow={C.voltGlow} accent={`${C.volt}33`} style={{ marginBottom: 16 }}>
                  <div style={{ color: C.voltDim, fontSize: 13, lineHeight: 1.6 }}>
                    Push updated plan to {client.name}'s app. They'll get a notification.
                  </div>
                </Card>
                <SectionLabel>Select what to push</SectionLabel>
                {[
                  { label: "Updated weekly schedule", on: true },
                  { label: "Exercise modifications", on: true },
                  { label: "New volume targets", on: true },
                  { label: "Deload week trigger", on: false },
                ].map((item, i) => (
                  <Card key={i} style={{ marginBottom: 6, padding: "10px 14px" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                      <span style={{ color: C.white, fontSize: 13 }}>{item.label}</span>
                      <div style={{
                        width: 36, height: 20, borderRadius: 10, padding: 2,
                        background: item.on ? C.volt : C.surfaceAlt,
                        display: "flex", alignItems: "center", justifyContent: item.on ? "flex-end" : "flex-start",
                        cursor: "pointer", transition: "all 0.2s",
                      }}>
                        <div style={{ width: 16, height: 16, borderRadius: "50%", background: item.on ? "#000" : C.gray }} />
                      </div>
                    </div>
                  </Card>
                ))}
                <button onClick={() => setPushed(true)} style={{
                  width: "100%", background: C.volt, border: "none", borderRadius: 12,
                  padding: "16px 0", marginTop: 12, color: "#000",
                  fontFamily: "'Bebas Neue', sans-serif", fontSize: 18, letterSpacing: 2, cursor: "pointer",
                }}>PUSH TO CLIENT ▶</button>
              </div>
            ) : (
              <div style={{ textAlign: "center", padding: "40px 0" }}>
                <div style={{ fontSize: 48, marginBottom: 12 }}>✅</div>
                <div style={{ color: C.volt, fontFamily: "'Bebas Neue', sans-serif", fontSize: 24, letterSpacing: 2 }}>PUSHED!</div>
                <div style={{ color: C.gray, fontSize: 13, marginTop: 8 }}>{client.name} has been notified</div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

// ── SCREEN: ATHLETE WORKOUT VIEW (with smart features) ──────────
const AthleteWorkoutScreen = ({ onBack }) => {
  const [setData, setSetData] = useState({ weight: "185", reps: "8", rpe: 8 });
  const [showSwap, setShowSwap] = useState(false);
  const [voiceLogging, setVoiceLogging] = useState(false);
  const [showRest, setShowRest] = useState(false);
  const [restTime, setRestTime] = useState(90);
  const [smartRestSuggestion, setSmartRestSuggestion] = useState(null);
  const [swaps, setSwaps] = useState(null);
  const [swapLoading, setSwapLoading] = useState(false);

  useEffect(() => {
    if (!showRest) return;
    if (restTime <= 0) { setShowRest(false); return; }
    const id = setTimeout(() => setRestTime(t => t - 1), 1000);
    return () => clearTimeout(id);
  }, [restTime, showRest]);

  const completeSet = () => {
    // Smart rest based on RPE
    let suggested = 90;
    let reason = "Standard 90s rest";
    if (setData.rpe >= 9) { suggested = 180; reason = "RPE 9+ — extended ATP recovery (+90s)"; }
    else if (setData.rpe >= 8) { suggested = 120; reason = "RPE 8 — extra 30s for recovery"; }
    setRestTime(suggested);
    setSmartRestSuggestion(reason);
    setShowRest(true);
  };

  const findSwaps = async () => {
    setSwapLoading(true);
    const txt = await callAI(
      "You are VOLT AI exercise swap engine. Suggest 3 biomechanically equivalent exercise swaps for the bench press when bench is unavailable. For each: name, why it's equivalent, equipment needed. Format as numbered list with brief explanation each.",
      "Bench press is taken at the gym. I have access to: dumbbells, cables, smith machine, dip bars. Original intent: chest hypertrophy, 3×8 at moderate-heavy load."
    ).catch(() => "Unable to load swaps.");
    setSwaps(txt);
    setSwapLoading(false);
  };

  return (
    <div style={{ padding: "0 0 100px" }}>
      <div style={{ padding: "14px 20px 16px", borderBottom: `1px solid ${C.border}` }}>
        <button onClick={onBack} style={{ background: "none", border: "none", color: C.volt, fontSize: 13, fontWeight: 700, cursor: "pointer", marginBottom: 10 }}>← Back</button>
        <div style={{ color: C.gray, fontSize: 11, letterSpacing: 1.5, textTransform: "uppercase" }}>Athlete View</div>
        <div style={{ color: C.white, fontFamily: "'Bebas Neue', sans-serif", fontSize: 24, letterSpacing: 1 }}>
          PUSH DAY A · <span style={{ color: C.volt }}>EXERCISE 1/6</span>
        </div>
      </div>

      <div style={{ padding: "16px 20px" }}>
        {/* Exercise card */}
        <Card style={{ marginBottom: 14 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
            <div>
              <Tag color={C.volt}>3×8 @ 185 LBS</Tag>
              <div style={{ color: C.white, fontFamily: "'Bebas Neue', sans-serif", fontSize: 24, letterSpacing: 0.5, marginTop: 6 }}>Barbell Bench Press</div>
              <div style={{ color: C.gray, fontSize: 12 }}>Chest · Compound</div>
            </div>
            <button onClick={() => { setShowSwap(true); findSwaps(); }} style={{
              background: `${C.blue}22`, border: `1px solid ${C.blue}`, borderRadius: 8,
              padding: "6px 10px", color: C.blue, fontSize: 11, fontWeight: 700, cursor: "pointer",
            }}>↔ SWAP</button>
          </div>
          <div style={{ marginTop: 10, padding: "8px 10px", background: `${C.volt}08`, border: `1px solid ${C.volt}22`, borderRadius: 8 }}>
            <div style={{ color: C.voltDim, fontSize: 11 }}>⚡ Last week: 175×8 — try 185 today</div>
          </div>
        </Card>

        {/* Voice Logging */}
        <Card style={{ marginBottom: 14, padding: 12 }}>
          <button onClick={() => setVoiceLogging(!voiceLogging)} style={{
            width: "100%", background: voiceLogging ? `${C.red}22` : C.surfaceAlt,
            border: `1px solid ${voiceLogging ? C.red : C.border}`, borderRadius: 10,
            padding: "12px 16px", display: "flex", justifyContent: "space-between", alignItems: "center",
            cursor: "pointer", fontFamily: "'DM Sans', sans-serif",
          }}>
            <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
              <div style={{
                width: 32, height: 32, borderRadius: "50%",
                background: voiceLogging ? C.red : C.purple,
                display: "flex", alignItems: "center", justifyContent: "center",
                animation: voiceLogging ? "pulse 1s infinite" : "none",
              }}>🎤</div>
              <div style={{ textAlign: "left" }}>
                <div style={{ color: voiceLogging ? C.red : C.white, fontSize: 13, fontWeight: 700 }}>
                  {voiceLogging ? "Listening..." : "Voice Log Set"}
                </div>
                <div style={{ color: C.gray, fontSize: 10 }}>
                  {voiceLogging ? "\"I just did 8 reps at 185 pounds\"" : "Tap and speak naturally"}
                </div>
              </div>
            </div>
            {voiceLogging && <Tag color={C.red} size="sm">REC</Tag>}
          </button>
        </Card>

        {/* Manual Set Logger */}
        <SectionLabel>Set 1</SectionLabel>
        <Card style={{ marginBottom: 14 }}>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 12 }}>
            <div>
              <div style={{ color: C.gray, fontSize: 10, letterSpacing: 1.2, textTransform: "uppercase", marginBottom: 4 }}>Weight (lbs)</div>
              <input value={setData.weight} onChange={e => setSetData({...setData, weight: e.target.value})} style={{ width: "100%", background: C.surfaceAlt, border: `1px solid ${C.border}`, borderRadius: 8, padding: "10px", color: C.white, fontSize: 18, fontFamily: "'Bebas Neue', sans-serif", textAlign: "center", outline: "none" }} />
            </div>
            <div>
              <div style={{ color: C.gray, fontSize: 10, letterSpacing: 1.2, textTransform: "uppercase", marginBottom: 4 }}>Reps</div>
              <input value={setData.reps} onChange={e => setSetData({...setData, reps: e.target.value})} style={{ width: "100%", background: C.surfaceAlt, border: `1px solid ${C.border}`, borderRadius: 8, padding: "10px", color: C.white, fontSize: 18, fontFamily: "'Bebas Neue', sans-serif", textAlign: "center", outline: "none" }} />
            </div>
          </div>
          <div style={{ marginBottom: 12 }}>
            <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 4 }}>
              <span style={{ color: C.gray, fontSize: 10, letterSpacing: 1.2, textTransform: "uppercase" }}>RPE (Effort)</span>
              <span style={{ color: setData.rpe >= 9 ? C.red : setData.rpe >= 8 ? C.orange : C.green, fontFamily: "'Bebas Neue', sans-serif", fontSize: 18 }}>{setData.rpe}/10</span>
            </div>
            <input type="range" min={1} max={10} value={setData.rpe} onChange={e => setSetData({...setData, rpe: Number(e.target.value)})}
              style={{ width: "100%", accentColor: setData.rpe >= 9 ? C.red : setData.rpe >= 8 ? C.orange : C.green }} />
          </div>
          <button onClick={completeSet} style={{
            width: "100%", background: C.volt, border: "none", borderRadius: 10,
            padding: "14px 0", color: "#000", fontFamily: "'Bebas Neue', sans-serif",
            fontSize: 16, letterSpacing: 1.5, cursor: "pointer",
          }}>✓ COMPLETE SET</button>
        </Card>
      </div>

      {/* Smart Rest Modal */}
      {showRest && (
        <div style={{
          position: "fixed", inset: 0, background: "rgba(0,0,0,0.85)", backdropFilter: "blur(8px)",
          display: "flex", alignItems: "center", justifyContent: "center", zIndex: 1000, padding: 20,
        }}>
          <Card style={{ background: C.surface, border: `2px solid ${C.volt}`, padding: 24, maxWidth: 320, width: "100%" }}>
            <div style={{ textAlign: "center", marginBottom: 16 }}>
              <Tag color={C.volt}>⚡ SMART REST</Tag>
              <div style={{ color: C.white, fontFamily: "'Bebas Neue', sans-serif", fontSize: 56, letterSpacing: 2, marginTop: 12 }}>
                {Math.floor(restTime/60)}:{String(restTime%60).padStart(2,"0")}
              </div>
              <div style={{ color: C.voltDim, fontSize: 11, marginTop: 4, lineHeight: 1.5 }}>{smartRestSuggestion}</div>
            </div>
            <div style={{ background: C.surfaceAlt, borderRadius: 8, padding: 10, marginBottom: 14 }}>
              <Bar pct={1 - (restTime / (smartRestSuggestion?.includes("180") ? 180 : smartRestSuggestion?.includes("120") ? 120 : 90))} animated />
            </div>
            <div style={{ display: "flex", gap: 8 }}>
              <button onClick={() => setRestTime(t => t + 30)} style={{ flex: 1, background: "none", border: `1px solid ${C.border}`, borderRadius: 8, padding: "10px 0", color: C.gray, fontSize: 12, cursor: "pointer" }}>+30s</button>
              <button onClick={() => setShowRest(false)} style={{ flex: 1, background: C.volt, border: "none", borderRadius: 8, padding: "10px 0", color: "#000", fontSize: 13, fontWeight: 700, cursor: "pointer", fontFamily: "'Bebas Neue', sans-serif", letterSpacing: 1 }}>SKIP REST</button>
            </div>
          </Card>
        </div>
      )}

      {/* Swap Modal */}
      {showSwap && (
        <div style={{
          position: "fixed", inset: 0, background: "rgba(0,0,0,0.85)", backdropFilter: "blur(8px)",
          display: "flex", alignItems: "center", justifyContent: "center", zIndex: 1000, padding: 20,
        }}>
          <Card style={{ background: C.surface, border: `2px solid ${C.blue}`, padding: 20, maxWidth: 380, width: "100%", maxHeight: "80vh", overflowY: "auto" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
              <Tag color={C.blue}>↔ SWAP ENGINE</Tag>
              <button onClick={() => { setShowSwap(false); setSwaps(null); }} style={{ background: "none", border: "none", color: C.gray, fontSize: 18, cursor: "pointer" }}>✕</button>
            </div>
            <div style={{ color: C.white, fontFamily: "'Bebas Neue', sans-serif", fontSize: 18, marginBottom: 8 }}>Bench Press is taken</div>
            <div style={{ color: C.gray, fontSize: 11, marginBottom: 14 }}>VOLT AI is finding biomechanically equivalent swaps based on your equipment...</div>
            {swapLoading && (
              <div style={{ textAlign: "center", padding: "20px 0" }}>
                <div style={{ display: "flex", gap: 6, justifyContent: "center" }}>
                  {[0,1,2].map(i => <div key={i} style={{ width: 7, height: 7, borderRadius: "50%", background: C.blue, animation: `pulse 1s ${i*0.15}s infinite` }} />)}
                </div>
              </div>
            )}
            {swaps && (
              <div style={{ background: `${C.blue}08`, border: `1px solid ${C.blue}33`, borderRadius: 10, padding: 14, color: "#a8c4ff", fontSize: 12, lineHeight: 1.7, whiteSpace: "pre-wrap", maxHeight: 280, overflowY: "auto" }}>
                {swaps}
              </div>
            )}
          </Card>
        </div>
      )}
    </div>
  );
};

// ── SHELL ────────────────────────────────────────────────────────
export default function App() {
  const [mode, setMode] = useState("trainer"); // trainer or athlete
  const [screen, setScreen] = useState("command");
  const [selectedClient, setSelectedClient] = useState(null);

  const handleNav = (s, client) => {
    if (client) setSelectedClient(client);
    setScreen(s);
  };

  return (
    <>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Bebas+Neue&family=DM+Sans:wght@400;600;700&display=swap');
        * { box-sizing: border-box; margin: 0; padding: 0; }
        body { background: #060608; }
        ::-webkit-scrollbar { display: none; }
        input, button, textarea { font-family: 'DM Sans', sans-serif; }
        input::placeholder, textarea::placeholder { color: #6b6b7a; }
        @keyframes pulse { 0%,100%{opacity:0.3;transform:scale(0.8)} 50%{opacity:1;transform:scale(1.1)} }
        @keyframes shimmer { 0%{opacity:0.7} 50%{opacity:1} 100%{opacity:0.7} }
        @keyframes fadeIn { from{opacity:0;transform:translateY(6px)} to{opacity:1;transform:translateY(0)} }
        input[type="range"] { -webkit-appearance: none; height: 4px; background: #1c1c24; border-radius: 2px; }
        input[type="range"]::-webkit-slider-thumb { -webkit-appearance: none; width: 18px; height: 18px; background: #C8FF00; border-radius: 50%; cursor: pointer; }
      `}</style>
      <div style={{
        background: C.bg, minHeight: "100vh", maxWidth: 430, margin: "0 auto",
        fontFamily: "'DM Sans', sans-serif", color: C.white, overflowX: "hidden",
        animation: "fadeIn 0.2s ease",
      }}>
        {/* Top bar */}
        <div style={{
          position: "sticky", top: 0, zIndex: 100,
          background: `${C.bg}f0`, backdropFilter: "blur(16px)",
          borderBottom: `1px solid ${C.border}`,
          padding: "10px 20px", display: "flex", alignItems: "center", justifyContent: "space-between",
        }}>
          <div style={{ fontFamily: "'Bebas Neue', sans-serif", fontSize: 20, letterSpacing: 4, color: C.volt }}>
            VOLT<span style={{ color: C.white }}>AI</span>
          </div>
          {/* Mode Toggle */}
          <div style={{
            display: "flex", background: C.surface, border: `1px solid ${C.border}`,
            borderRadius: 16, padding: 2, gap: 0,
          }}>
            {["trainer", "athlete"].map(m => (
              <button key={m} onClick={() => { setMode(m); setScreen(m === "trainer" ? "command" : "workout"); setSelectedClient(null); }} style={{
                background: mode === m ? C.volt : "transparent",
                border: "none", borderRadius: 14, padding: "5px 12px",
                color: mode === m ? "#000" : C.gray,
                fontSize: 11, fontWeight: 700, cursor: "pointer", textTransform: "uppercase", letterSpacing: 0.5,
              }}>{m}</button>
            ))}
          </div>
        </div>

        <div style={{ overflowY: "auto" }}>
          {mode === "trainer" && (
            <>
              {screen === "command" && <CommandCenter onSelectClient={c => { setSelectedClient(c); setScreen("clientdetail"); }} onNav={handleNav} />}
              {screen === "roster" && <RosterScreen onSelectClient={c => { setSelectedClient(c); setScreen("clientdetail"); }} onAdd={() => setScreen("add")} />}
              {screen === "clientdetail" && selectedClient && <ClientDetailScreen client={selectedClient} onBack={() => setScreen("command")} onNav={handleNav} />}
              {screen === "planmanager" && selectedClient && <PlanManagerScreen client={selectedClient} onBack={() => setScreen("clientdetail")} />}
              {screen === "formaudit" && <FormAuditScreen onBack={() => setScreen("command")} />}
              {screen === "broadcast" && <BroadcastScreen onBack={() => setScreen("command")} />}
              {screen === "add" && (
                <div style={{ padding: 20 }}>
                  <button onClick={() => setScreen("command")} style={{ background: "none", border: "none", color: C.volt, fontSize: 13, fontWeight: 700, cursor: "pointer", marginBottom: 16 }}>← Back</button>
                  <div style={{ color: C.white, fontFamily: "'Bebas Neue', sans-serif", fontSize: 24 }}>Add Client (8-step assessment flow)</div>
                  <div style={{ color: C.gray, fontSize: 13, marginTop: 8, lineHeight: 1.5 }}>Client info → Goal → Experience → NASM/FMS/PAR-Q+/Y-Balance/ROM/Adaptive assessments → Program template → AI plan generation → Push to client</div>
                </div>
              )}
            </>
          )}
          {mode === "athlete" && (
            <AthleteWorkoutScreen onBack={() => setScreen("workout")} />
          )}
        </div>

        {/* Bottom Nav (trainer mode only) */}
        {mode === "trainer" && screen !== "clientdetail" && screen !== "planmanager" && (
          <div style={{
            position: "fixed", bottom: 0, left: "50%", transform: "translateX(-50%)",
            width: "100%", maxWidth: 430,
            background: `${C.bg}f0`, backdropFilter: "blur(16px)",
            borderTop: `1px solid ${C.border}`,
            display: "flex", padding: "8px 0 16px", zIndex: 200,
          }}>
            {[
              { id: "command", icon: "⬡", label: "Center" },
              { id: "roster", icon: "👥", label: "Roster" },
              { id: "formaudit", icon: "🎥", label: "Form" },
              { id: "broadcast", icon: "📢", label: "Cast" },
            ].map(n => (
              <button key={n.id} onClick={() => setScreen(n.id)} style={{
                flex: 1, background: "none", border: "none",
                display: "flex", flexDirection: "column", alignItems: "center", gap: 3,
                cursor: "pointer", padding: "4px 0",
              }}>
                <div style={{ fontSize: 18, color: screen === n.id ? C.volt : C.grayMid, filter: screen === n.id ? `drop-shadow(0 0 6px ${C.volt})` : "none" }}>{n.icon}</div>
                <div style={{ fontSize: 10, fontWeight: 700, color: screen === n.id ? C.volt : C.grayMid }}>{n.label}</div>
              </button>
            ))}
          </div>
        )}
      </div>
    </>
  );
}
