import { useState, useEffect, useRef } from "react";

const COLORS = {
  bg: "#080808",
  surface: "#111111",
  surfaceAlt: "#161616",
  border: "#1e1e1e",
  borderLight: "#2a2a2a",
  volt: "#C8FF00",
  voltDim: "#9ABF00",
  voltGlow: "rgba(200,255,0,0.12)",
  white: "#FFFFFF",
  gray: "#888888",
  grayLight: "#555555",
  red: "#FF3B3B",
  blue: "#3B8BFF",
  orange: "#FF8C3B",
};

const style = (obj) => obj;

// ── Shared micro-components ──────────────────────────────────────
const VoltBadge = ({ children }) => (
  <span style={{
    background: COLORS.volt, color: "#000", fontFamily: "'Bebas Neue', sans-serif",
    fontSize: 11, letterSpacing: 1.5, padding: "2px 8px", borderRadius: 2,
    fontWeight: 700,
  }}>{children}</span>
);

const StatPill = ({ label, value, accent }) => (
  <div style={{
    background: COLORS.surface, border: `1px solid ${COLORS.border}`,
    borderRadius: 8, padding: "10px 14px", flex: 1, minWidth: 0,
  }}>
    <div style={{ color: COLORS.gray, fontSize: 10, letterSpacing: 1.2, textTransform: "uppercase", marginBottom: 4 }}>{label}</div>
    <div style={{ color: accent || COLORS.white, fontFamily: "'Bebas Neue', sans-serif", fontSize: 22, letterSpacing: 1 }}>{value}</div>
  </div>
);

const ProgressRing = ({ pct, size = 56, stroke = 4, color = COLORS.volt, children }) => {
  const r = (size - stroke) / 2;
  const circ = 2 * Math.PI * r;
  return (
    <svg width={size} height={size} style={{ transform: "rotate(-90deg)" }}>
      <circle cx={size/2} cy={size/2} r={r} fill="none" stroke={COLORS.border} strokeWidth={stroke} />
      <circle cx={size/2} cy={size/2} r={r} fill="none" stroke={color}
        strokeWidth={stroke} strokeLinecap="round"
        strokeDasharray={circ} strokeDashoffset={circ * (1 - pct)} />
      <foreignObject x={0} y={0} width={size} height={size} style={{ transform: "rotate(90deg)" }}>
        <div style={{ width: size, height: size, display: "flex", alignItems: "center", justifyContent: "center" }}>
          {children}
        </div>
      </foreignObject>
    </svg>
  );
};

// ── AI Chat Bubble ───────────────────────────────────────────────
const AIMessage = ({ msg, isUser }) => (
  <div style={{ display: "flex", justifyContent: isUser ? "flex-end" : "flex-start", marginBottom: 10 }}>
    {!isUser && (
      <div style={{
        width: 28, height: 28, borderRadius: "50%", background: COLORS.volt,
        display: "flex", alignItems: "center", justifyContent: "center",
        marginRight: 8, flexShrink: 0, alignSelf: "flex-end",
      }}>
        <span style={{ fontSize: 12 }}>⚡</span>
      </div>
    )}
    <div style={{
      maxWidth: "78%", padding: "10px 14px", borderRadius: isUser ? "16px 16px 4px 16px" : "16px 16px 16px 4px",
      background: isUser ? COLORS.volt : COLORS.surface,
      color: isUser ? "#000" : COLORS.white,
      border: isUser ? "none" : `1px solid ${COLORS.border}`,
      fontSize: 13, lineHeight: 1.5, fontFamily: "'DM Sans', sans-serif",
    }}>{msg}</div>
  </div>
);

// ── Pages ────────────────────────────────────────────────────────

// DASHBOARD
const Dashboard = () => {
  const [aiExpanded, setAiExpanded] = useState(false);
  const [aiInput, setAiInput] = useState("");
  const [messages, setMessages] = useState([
    { text: "Good morning, Ashanti. You're on a 12-day streak 🔥 Today's push session is loaded. Ready?", isUser: false }
  ]);
  const [loading, setLoading] = useState(false);

  const sendMessage = async () => {
    if (!aiInput.trim()) return;
    const userMsg = aiInput;
    setAiInput("");
    setMessages(prev => [...prev, { text: userMsg, isUser: true }]);
    setLoading(true);
    try {
      const res = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model: "claude-sonnet-4-20250514",
          max_tokens: 1000,
          system: "You are VOLT, an elite AI personal trainer. You are direct, motivating, and data-driven. You speak like a knowledgeable coach — never generic. Keep responses under 3 sentences. Use the user's name Ashanti occasionally.",
          messages: [
            ...messages.filter(m => !m.isUser).slice(-2).map(m => ({ role: "assistant", content: m.text })),
            { role: "user", content: userMsg }
          ]
        })
      });
      const data = await res.json();
      const reply = data.content?.[0]?.text || "Let's get to work.";
      setMessages(prev => [...prev, { text: reply, isUser: false }]);
    } catch {
      setMessages(prev => [...prev, { text: "Focus. Let's get moving.", isUser: false }]);
    }
    setLoading(false);
  };

  return (
    <div style={{ padding: "0 0 80px" }}>
      {/* Header */}
      <div style={{ padding: "24px 20px 16px", display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
        <div>
          <div style={{ color: COLORS.gray, fontSize: 12, letterSpacing: 1.5, textTransform: "uppercase" }}>Monday, Apr 20</div>
          <div style={{ color: COLORS.white, fontFamily: "'Bebas Neue', sans-serif", fontSize: 32, letterSpacing: 1, lineHeight: 1.1 }}>
            GOOD MORNING,<br /><span style={{ color: COLORS.volt }}>ASHANTI</span>
          </div>
        </div>
        <div style={{ position: "relative" }}>
          <div style={{
            width: 44, height: 44, borderRadius: "50%",
            background: "linear-gradient(135deg, #C8FF00, #6B8F00)",
            display: "flex", alignItems: "center", justifyContent: "center",
            fontFamily: "'Bebas Neue', sans-serif", fontSize: 18, color: "#000"
          }}>AP</div>
          <div style={{
            position: "absolute", bottom: 0, right: 0, width: 12, height: 12,
            background: COLORS.volt, borderRadius: "50%", border: `2px solid ${COLORS.bg}`
          }} />
        </div>
      </div>

      {/* Today's workout card */}
      <div style={{ padding: "0 20px 16px" }}>
        <div style={{
          background: `linear-gradient(135deg, #0f1a00 0%, #1a2800 100%)`,
          border: `1px solid ${COLORS.volt}33`,
          borderRadius: 16, padding: 20, position: "relative", overflow: "hidden"
        }}>
          <div style={{
            position: "absolute", top: -20, right: -20, width: 120, height: 120,
            background: COLORS.voltGlow, borderRadius: "50%", filter: "blur(30px)"
          }} />
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 16 }}>
            <div>
              <VoltBadge>TODAY'S SESSION</VoltBadge>
              <div style={{ color: COLORS.white, fontFamily: "'Bebas Neue', sans-serif", fontSize: 26, letterSpacing: 1, marginTop: 8 }}>
                PUSH DAY A
              </div>
              <div style={{ color: COLORS.gray, fontSize: 12 }}>Chest · Shoulders · Triceps</div>
            </div>
            <ProgressRing pct={0} size={52} stroke={3}>
              <span style={{ color: COLORS.volt, fontFamily: "'Bebas Neue', sans-serif", fontSize: 11 }}>0%</span>
            </ProgressRing>
          </div>
          <div style={{ display: "flex", gap: 12, marginBottom: 16 }}>
            {["6 exercises", "~52 min", "↑ RPE 8"].map(t => (
              <span key={t} style={{ color: COLORS.voltDim, fontSize: 12, fontWeight: 600 }}>{t}</span>
            ))}
          </div>
          <button style={{
            width: "100%", background: COLORS.volt, color: "#000",
            border: "none", borderRadius: 10, padding: "14px 0",
            fontFamily: "'Bebas Neue', sans-serif", fontSize: 18, letterSpacing: 2,
            cursor: "pointer",
          }}>START WORKOUT ▶</button>
        </div>
      </div>

      {/* Stats row */}
      <div style={{ padding: "0 20px 16px", display: "flex", gap: 8 }}>
        <StatPill label="Streak" value="12 🔥" accent={COLORS.orange} />
        <StatPill label="Week Vol" value="24,830" />
        <StatPill label="PRs This Mo" value="5" accent={COLORS.volt} />
      </div>

      {/* AI Coach panel */}
      <div style={{ padding: "0 20px 16px" }}>
        <div style={{
          background: COLORS.surface, border: `1px solid ${COLORS.border}`,
          borderRadius: 16, overflow: "hidden"
        }}>
          <button
            onClick={() => setAiExpanded(!aiExpanded)}
            style={{
              width: "100%", background: "none", border: "none", padding: "14px 16px",
              display: "flex", alignItems: "center", gap: 10, cursor: "pointer"
            }}
          >
            <div style={{
              width: 32, height: 32, borderRadius: "50%", background: COLORS.volt,
              display: "flex", alignItems: "center", justifyContent: "center", fontSize: 16, flexShrink: 0,
            }}>⚡</div>
            <div style={{ flex: 1, textAlign: "left" }}>
              <div style={{ color: COLORS.white, fontSize: 13, fontWeight: 700 }}>VOLT AI Coach</div>
              <div style={{ color: COLORS.gray, fontSize: 11 }}>Ask anything about your training</div>
            </div>
            <span style={{ color: COLORS.gray, fontSize: 16 }}>{aiExpanded ? "▲" : "▼"}</span>
          </button>

          {aiExpanded && (
            <div style={{ borderTop: `1px solid ${COLORS.border}` }}>
              <div style={{ padding: "12px 16px", maxHeight: 200, overflowY: "auto" }}>
                {messages.map((m, i) => <AIMessage key={i} msg={m.text} isUser={m.isUser} />)}
                {loading && (
                  <div style={{ display: "flex", gap: 4, padding: "8px 0" }}>
                    {[0,1,2].map(i => (
                      <div key={i} style={{
                        width: 6, height: 6, borderRadius: "50%", background: COLORS.volt,
                        animation: `pulse 1s ${i*0.2}s infinite`,
                      }} />
                    ))}
                  </div>
                )}
              </div>
              <div style={{ padding: "8px 12px 12px", display: "flex", gap: 8, borderTop: `1px solid ${COLORS.border}` }}>
                <input
                  value={aiInput}
                  onChange={e => setAiInput(e.target.value)}
                  onKeyDown={e => e.key === "Enter" && sendMessage()}
                  placeholder="Ask your coach..."
                  style={{
                    flex: 1, background: COLORS.surfaceAlt, border: `1px solid ${COLORS.border}`,
                    borderRadius: 8, padding: "10px 12px", color: COLORS.white, fontSize: 13,
                    fontFamily: "'DM Sans', sans-serif", outline: "none",
                  }}
                />
                <button
                  onClick={sendMessage}
                  style={{
                    background: COLORS.volt, border: "none", borderRadius: 8,
                    width: 40, cursor: "pointer", fontSize: 16, flexShrink: 0,
                  }}
                >→</button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Recent activity */}
      <div style={{ padding: "0 20px" }}>
        <div style={{ color: COLORS.gray, fontSize: 11, letterSpacing: 1.5, textTransform: "uppercase", marginBottom: 12 }}>Recent Sessions</div>
        {[
          { name: "Pull Day B", date: "Apr 18", vol: "21,400 lbs", duration: "48 min", prs: 1 },
          { name: "Leg Day A", date: "Apr 16", vol: "28,100 lbs", duration: "61 min", prs: 2 },
        ].map((s, i) => (
          <div key={i} style={{
            background: COLORS.surface, border: `1px solid ${COLORS.border}`,
            borderRadius: 12, padding: "14px 16px", marginBottom: 8,
            display: "flex", justifyContent: "space-between", alignItems: "center"
          }}>
            <div>
              <div style={{ color: COLORS.white, fontSize: 14, fontWeight: 700 }}>{s.name}</div>
              <div style={{ color: COLORS.gray, fontSize: 12 }}>{s.date} · {s.duration}</div>
            </div>
            <div style={{ textAlign: "right" }}>
              <div style={{ color: COLORS.white, fontSize: 13, fontWeight: 600 }}>{s.vol}</div>
              {s.prs > 0 && <VoltBadge>{s.prs} PR</VoltBadge>}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

// WORKOUT
const Workout = () => {
  const [currentExercise, setCurrentExercise] = useState(0);
  const [sets, setSets] = useState([
    [{ reps: "", weight: "", done: false }, { reps: "", weight: "", done: false }, { reps: "", weight: "", done: false }],
    [{ reps: "", weight: "", done: false }, { reps: "", weight: "", done: false }, { reps: "", weight: "", done: false }],
    [{ reps: "", weight: "", done: false }, { reps: "", weight: "", done: false }, { reps: "", weight: "", done: false }],
    [{ reps: "", weight: "", done: false }, { reps: "", weight: "", done: false }, { reps: "", weight: "", done: false }],
  ]);
  const [timer, setTimer] = useState(0);
  const [timerOn, setTimerOn] = useState(true);
  const [restTimer, setRestTimer] = useState(null);

  const exercises = [
    { name: "Barbell Bench Press", target: "3×8 @ 185 lbs", muscle: "Chest", lastBest: "3×8 @ 175 lbs", suggestion: "Try 185 lbs today — you're ready." },
    { name: "Incline DB Press", target: "3×10 @ 65 lbs", muscle: "Upper Chest", lastBest: "3×10 @ 60 lbs", suggestion: "Bump to 65 lbs. Controlled eccentric." },
    { name: "Cable Fly", target: "3×12 @ 30 lbs", muscle: "Chest", lastBest: "3×12 @ 30 lbs", suggestion: "Match last week. Focus on squeeze." },
    { name: "OHP", target: "3×8 @ 115 lbs", muscle: "Shoulders", lastBest: "3×6 @ 115 lbs", suggestion: "Go for 8 reps — you stalled here before." },
  ];

  useEffect(() => {
    if (!timerOn) return;
    const id = setInterval(() => setTimer(t => t + 1), 1000);
    return () => clearInterval(id);
  }, [timerOn]);

  useEffect(() => {
    if (restTimer === null) return;
    if (restTimer <= 0) { setRestTimer(null); return; }
    const id = setTimeout(() => setRestTimer(t => t - 1), 1000);
    return () => clearTimeout(id);
  }, [restTimer]);

  const fmt = (s) => `${Math.floor(s/60)}:${String(s%60).padStart(2,"0")}`;

  const toggleSet = (ei, si) => {
    setSets(prev => {
      const next = prev.map(e => [...e.map(s => ({...s}))]);
      next[ei][si].done = !next[ei][si].done;
      if (next[ei][si].done) setRestTimer(90);
      return next;
    });
  };

  const doneSets = sets[currentExercise].filter(s => s.done).length;
  const ex = exercises[currentExercise];

  return (
    <div style={{ padding: "0 0 80px" }}>
      {/* Top bar */}
      <div style={{
        padding: "16px 20px", display: "flex", alignItems: "center",
        justifyContent: "space-between", borderBottom: `1px solid ${COLORS.border}`
      }}>
        <div>
          <div style={{ color: COLORS.gray, fontSize: 11, letterSpacing: 1.2, textTransform: "uppercase" }}>Push Day A</div>
          <div style={{ color: COLORS.white, fontFamily: "'Bebas Neue', sans-serif", fontSize: 20, letterSpacing: 1 }}>
            {currentExercise + 1} / {exercises.length} Exercises
          </div>
        </div>
        <div style={{
          background: COLORS.surface, border: `1px solid ${COLORS.border}`,
          borderRadius: 8, padding: "6px 12px", textAlign: "center"
        }}>
          <div style={{ color: COLORS.volt, fontFamily: "'Bebas Neue', sans-serif", fontSize: 20, letterSpacing: 1 }}>{fmt(timer)}</div>
          <div style={{ color: COLORS.gray, fontSize: 10 }}>ELAPSED</div>
        </div>
      </div>

      {/* Rest timer banner */}
      {restTimer !== null && (
        <div style={{
          background: `linear-gradient(90deg, #0a1a00, #0f2800)`,
          border: `1px solid ${COLORS.volt}44`,
          padding: "10px 20px", display: "flex", justifyContent: "space-between", alignItems: "center"
        }}>
          <div style={{ color: COLORS.volt, fontFamily: "'Bebas Neue', sans-serif", fontSize: 14, letterSpacing: 1 }}>
            ⏱ REST — {fmt(restTimer)} remaining
          </div>
          <button onClick={() => setRestTimer(0)} style={{
            background: "none", border: `1px solid ${COLORS.volt}44`, borderRadius: 6,
            color: COLORS.volt, fontSize: 11, padding: "4px 10px", cursor: "pointer"
          }}>SKIP</button>
        </div>
      )}

      {/* Exercise card */}
      <div style={{ padding: "16px 20px" }}>
        <div style={{
          background: COLORS.surface, border: `1px solid ${COLORS.border}`,
          borderRadius: 16, padding: 20
        }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 4 }}>
            <div>
              <div style={{ color: COLORS.gray, fontSize: 11, letterSpacing: 1.2, textTransform: "uppercase" }}>{ex.muscle}</div>
              <div style={{ color: COLORS.white, fontFamily: "'Bebas Neue', sans-serif", fontSize: 24, letterSpacing: 0.5, lineHeight: 1.1 }}>{ex.name}</div>
            </div>
            <ProgressRing pct={doneSets / 3} size={44} stroke={3}>
              <span style={{ color: COLORS.volt, fontFamily: "'Bebas Neue', sans-serif", fontSize: 11 }}>{doneSets}/3</span>
            </ProgressRing>
          </div>
          <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
            <span style={{ color: COLORS.volt, fontSize: 13, fontWeight: 700 }}>{ex.target}</span>
            <span style={{ color: COLORS.grayLight, fontSize: 12 }}>Last: {ex.lastBest}</span>
          </div>

          {/* AI Suggestion */}
          <div style={{
            background: "#0a1400", border: `1px solid ${COLORS.volt}33`,
            borderRadius: 10, padding: "10px 12px", marginTop: 12,
            display: "flex", gap: 8, alignItems: "flex-start"
          }}>
            <span style={{ fontSize: 14, flexShrink: 0 }}>⚡</span>
            <div style={{ color: COLORS.voltDim, fontSize: 12, lineHeight: 1.5 }}>{ex.suggestion}</div>
          </div>
        </div>
      </div>

      {/* Sets logger */}
      <div style={{ padding: "0 20px 16px" }}>
        <div style={{ color: COLORS.gray, fontSize: 11, letterSpacing: 1.5, textTransform: "uppercase", marginBottom: 10 }}>Log Sets</div>
        <div style={{
          background: COLORS.surface, border: `1px solid ${COLORS.border}`,
          borderRadius: 12, overflow: "hidden"
        }}>
          <div style={{ display: "flex", padding: "8px 16px", borderBottom: `1px solid ${COLORS.border}` }}>
            {["Set", "Weight (lbs)", "Reps", "✓"].map(h => (
              <div key={h} style={{ flex: h === "Set" ? 0.5 : 1, color: COLORS.gray, fontSize: 11, letterSpacing: 1, textTransform: "uppercase", textAlign: "center" }}>{h}</div>
            ))}
          </div>
          {sets[currentExercise].map((set, si) => (
            <div key={si} style={{
              display: "flex", alignItems: "center", padding: "10px 16px",
              borderBottom: si < 2 ? `1px solid ${COLORS.border}` : "none",
              background: set.done ? "#0a1a00" : "transparent",
            }}>
              <div style={{ flex: 0.5, color: COLORS.gray, fontSize: 14, fontWeight: 700, textAlign: "center" }}>{si + 1}</div>
              <div style={{ flex: 1, textAlign: "center" }}>
                <input defaultValue="185" style={{
                  background: COLORS.surfaceAlt, border: `1px solid ${COLORS.border}`,
                  borderRadius: 6, padding: "6px 8px", color: COLORS.white, fontSize: 14,
                  width: 64, textAlign: "center", fontFamily: "'DM Sans', sans-serif", outline: "none",
                }} />
              </div>
              <div style={{ flex: 1, textAlign: "center" }}>
                <input defaultValue="8" style={{
                  background: COLORS.surfaceAlt, border: `1px solid ${COLORS.border}`,
                  borderRadius: 6, padding: "6px 8px", color: COLORS.white, fontSize: 14,
                  width: 48, textAlign: "center", fontFamily: "'DM Sans', sans-serif", outline: "none",
                }} />
              </div>
              <div style={{ flex: 1, textAlign: "center" }}>
                <button
                  onClick={() => toggleSet(currentExercise, si)}
                  style={{
                    width: 32, height: 32, borderRadius: "50%", cursor: "pointer",
                    background: set.done ? COLORS.volt : "none",
                    border: `2px solid ${set.done ? COLORS.volt : COLORS.grayLight}`,
                    color: set.done ? "#000" : COLORS.grayLight, fontSize: 14, fontWeight: 900,
                  }}
                >{set.done ? "✓" : ""}</button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Nav between exercises */}
      <div style={{ padding: "0 20px", display: "flex", gap: 10 }}>
        <button
          onClick={() => setCurrentExercise(e => Math.max(0, e - 1))}
          disabled={currentExercise === 0}
          style={{
            flex: 1, background: COLORS.surface, border: `1px solid ${COLORS.border}`,
            borderRadius: 10, padding: "12px 0", color: currentExercise === 0 ? COLORS.grayLight : COLORS.white,
            fontFamily: "'Bebas Neue', sans-serif", fontSize: 16, letterSpacing: 1, cursor: "pointer",
          }}
        >← PREV</button>
        <button
          onClick={() => setCurrentExercise(e => Math.min(exercises.length - 1, e + 1))}
          style={{
            flex: 2, background: COLORS.volt, border: "none",
            borderRadius: 10, padding: "12px 0", color: "#000",
            fontFamily: "'Bebas Neue', sans-serif", fontSize: 16, letterSpacing: 1, cursor: "pointer",
          }}
        >{currentExercise < exercises.length - 1 ? "NEXT EXERCISE →" : "FINISH WORKOUT ✓"}</button>
      </div>
    </div>
  );
};

// ANALYTICS
const Analytics = () => {
  const weeks = ["W1", "W2", "W3", "W4", "W5", "W6", "W7", "W8"];
  const volume = [18400, 21200, 19800, 24100, 22600, 25300, 23800, 24830];
  const maxV = Math.max(...volume);

  return (
    <div style={{ padding: "0 0 80px" }}>
      <div style={{ padding: "24px 20px 16px" }}>
        <div style={{ color: COLORS.gray, fontSize: 11, letterSpacing: 1.5, textTransform: "uppercase" }}>Performance</div>
        <div style={{ color: COLORS.white, fontFamily: "'Bebas Neue', sans-serif", fontSize: 32, letterSpacing: 1 }}>
          ANALYTICS
        </div>
      </div>

      {/* Summary stats */}
      <div style={{ padding: "0 20px 16px", display: "flex", gap: 8 }}>
        <StatPill label="Avg Vol/Week" value="22.5K" />
        <StatPill label="Sessions" value="24" accent={COLORS.volt} />
        <StatPill label="PRs Set" value="11" accent={COLORS.orange} />
      </div>

      {/* Volume chart */}
      <div style={{ padding: "0 20px 20px" }}>
        <div style={{
          background: COLORS.surface, border: `1px solid ${COLORS.border}`,
          borderRadius: 16, padding: 20
        }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 20 }}>
            <div>
              <div style={{ color: COLORS.white, fontSize: 14, fontWeight: 700 }}>Weekly Volume</div>
              <div style={{ color: COLORS.gray, fontSize: 12 }}>Total load lifted (lbs)</div>
            </div>
            <VoltBadge>+35% ↑</VoltBadge>
          </div>
          <div style={{ display: "flex", alignItems: "flex-end", gap: 6, height: 120 }}>
            {volume.map((v, i) => (
              <div key={i} style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", gap: 4 }}>
                <div style={{
                  width: "100%", borderRadius: "4px 4px 0 0",
                  height: (v / maxV) * 100,
                  background: i === volume.length - 1
                    ? `linear-gradient(180deg, ${COLORS.volt}, ${COLORS.voltDim})`
                    : COLORS.surfaceAlt,
                  border: i === volume.length - 1 ? `1px solid ${COLORS.volt}` : `1px solid ${COLORS.border}`,
                }} />
                <div style={{ color: COLORS.gray, fontSize: 10 }}>{weeks[i]}</div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Lift breakdown */}
      <div style={{ padding: "0 20px" }}>
        <div style={{ color: COLORS.gray, fontSize: 11, letterSpacing: 1.5, textTransform: "uppercase", marginBottom: 12 }}>Lift Progression</div>
        {[
          { name: "Bench Press", current: "185 lbs", change: "+10", pct: 0.74 },
          { name: "Squat", current: "265 lbs", change: "+20", pct: 0.88 },
          { name: "Deadlift", current: "315 lbs", change: "+15", pct: 0.92 },
          { name: "OHP", current: "125 lbs", change: "+10", pct: 0.62 },
        ].map((lift, i) => (
          <div key={i} style={{
            background: COLORS.surface, border: `1px solid ${COLORS.border}`,
            borderRadius: 12, padding: "14px 16px", marginBottom: 8
          }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
              <div style={{ color: COLORS.white, fontSize: 14, fontWeight: 700 }}>{lift.name}</div>
              <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                <span style={{ color: COLORS.volt, fontSize: 12, fontWeight: 700 }}>+{lift.change}</span>
                <span style={{ color: COLORS.white, fontSize: 14, fontWeight: 700 }}>{lift.current}</span>
              </div>
            </div>
            <div style={{ background: COLORS.surfaceAlt, borderRadius: 4, height: 4, overflow: "hidden" }}>
              <div style={{
                height: "100%", borderRadius: 4, width: `${lift.pct * 100}%`,
                background: `linear-gradient(90deg, ${COLORS.voltDim}, ${COLORS.volt})`
              }} />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

// TRAINER (Clients View)
const Trainer = () => {
  const [activeClient, setActiveClient] = useState(null);

  const clients = [
    { name: "Marcus J.", goal: "Hypertrophy", sessions: 3, adherence: 92, lastSession: "Today", streak: 8, status: "active" },
    { name: "Keisha T.", goal: "Fat Loss", sessions: 2, adherence: 78, lastSession: "Yesterday", streak: 3, status: "active" },
    { name: "Devon R.", goal: "Strength", sessions: 4, adherence: 96, lastSession: "2 days ago", streak: 21, status: "star" },
    { name: "Priya S.", goal: "General Fitness", sessions: 2, adherence: 61, lastSession: "5 days ago", streak: 0, status: "atRisk" },
  ];

  const statusColor = { active: COLORS.volt, star: COLORS.orange, atRisk: COLORS.red };

  if (activeClient !== null) {
    const c = clients[activeClient];
    return (
      <div style={{ padding: "0 0 80px" }}>
        <div style={{ padding: "16px 20px", display: "flex", alignItems: "center", gap: 12, borderBottom: `1px solid ${COLORS.border}` }}>
          <button onClick={() => setActiveClient(null)} style={{ background: "none", border: "none", color: COLORS.volt, fontSize: 20, cursor: "pointer" }}>←</button>
          <div>
            <div style={{ color: COLORS.white, fontFamily: "'Bebas Neue', sans-serif", fontSize: 22, letterSpacing: 1 }}>{c.name}</div>
            <div style={{ color: COLORS.gray, fontSize: 12 }}>{c.goal}</div>
          </div>
        </div>
        <div style={{ padding: "16px 20px" }}>
          <div style={{ display: "flex", gap: 8, marginBottom: 16 }}>
            <StatPill label="Adherence" value={`${c.adherence}%`} accent={c.adherence > 85 ? COLORS.volt : COLORS.orange} />
            <StatPill label="Streak" value={`${c.streak}d`} accent={COLORS.orange} />
            <StatPill label="Sessions/wk" value={c.sessions} />
          </div>
          {/* Recent workouts for client */}
          <div style={{ color: COLORS.gray, fontSize: 11, letterSpacing: 1.5, textTransform: "uppercase", marginBottom: 10 }}>Recent Sessions</div>
          {["Push Day A — Apr 18 — 52 min", "Pull Day B — Apr 16 — 44 min", "Leg Day A — Apr 14 — 63 min"].map((s, i) => (
            <div key={i} style={{
              background: COLORS.surface, border: `1px solid ${COLORS.border}`,
              borderRadius: 10, padding: "12px 14px", marginBottom: 8,
              display: "flex", justifyContent: "space-between", alignItems: "center"
            }}>
              <div style={{ color: COLORS.white, fontSize: 13 }}>{s}</div>
              <span style={{ color: COLORS.volt, fontSize: 12 }}>View →</span>
            </div>
          ))}
          <div style={{ marginTop: 16 }}>
            <div style={{ color: COLORS.gray, fontSize: 11, letterSpacing: 1.5, textTransform: "uppercase", marginBottom: 10 }}>AI Insight</div>
            <div style={{
              background: "#0a1400", border: `1px solid ${COLORS.volt}33`,
              borderRadius: 12, padding: "14px 16px"
            }}>
              <div style={{ display: "flex", gap: 8 }}>
                <span style={{ fontSize: 16 }}>⚡</span>
                <div style={{ color: COLORS.voltDim, fontSize: 13, lineHeight: 1.6 }}>
                  {c.name.split(" ")[0]} is trending up on lower body volume (+18% this month). Consider adding a deload next week based on RPE data. Bench press has plateaued for 3 sessions — program variation recommended.
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div style={{ padding: "0 0 80px" }}>
      <div style={{ padding: "24px 20px 16px" }}>
        <div style={{ color: COLORS.gray, fontSize: 11, letterSpacing: 1.5, textTransform: "uppercase" }}>Trainer Mode</div>
        <div style={{ color: COLORS.white, fontFamily: "'Bebas Neue', sans-serif", fontSize: 32, letterSpacing: 1 }}>
          MY CLIENTS
        </div>
      </div>

      <div style={{ padding: "0 20px 16px", display: "flex", gap: 8 }}>
        <StatPill label="Active Clients" value="4" accent={COLORS.volt} />
        <StatPill label="Avg Adherence" value="82%" />
        <StatPill label="At Risk" value="1" accent={COLORS.red} />
      </div>

      <div style={{ padding: "0 20px" }}>
        <div style={{ color: COLORS.gray, fontSize: 11, letterSpacing: 1.5, textTransform: "uppercase", marginBottom: 12 }}>Client Roster</div>
        {clients.map((c, i) => (
          <button key={i} onClick={() => setActiveClient(i)} style={{
            width: "100%", background: COLORS.surface, border: `1px solid ${COLORS.border}`,
            borderRadius: 12, padding: "14px 16px", marginBottom: 8, cursor: "pointer",
            display: "flex", justifyContent: "space-between", alignItems: "center",
            textAlign: "left",
          }}>
            <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
              <div style={{
                width: 40, height: 40, borderRadius: "50%",
                background: `linear-gradient(135deg, ${statusColor[c.status]}33, ${statusColor[c.status]}11)`,
                border: `2px solid ${statusColor[c.status]}`,
                display: "flex", alignItems: "center", justifyContent: "center",
                fontFamily: "'Bebas Neue', sans-serif", fontSize: 14, color: statusColor[c.status],
              }}>{c.name.split(" ").map(n => n[0]).join("")}</div>
              <div>
                <div style={{ color: COLORS.white, fontSize: 14, fontWeight: 700 }}>{c.name}</div>
                <div style={{ color: COLORS.gray, fontSize: 12 }}>{c.goal} · {c.lastSession}</div>
              </div>
            </div>
            <div style={{ textAlign: "right" }}>
              <div style={{ color: statusColor[c.status], fontFamily: "'Bebas Neue', sans-serif", fontSize: 18 }}>{c.adherence}%</div>
              <div style={{ color: COLORS.gray, fontSize: 10 }}>ADHERENCE</div>
            </div>
          </button>
        ))}
      </div>
    </div>
  );
};

// RECORDS
const Records = () => (
  <div style={{ padding: "0 0 80px" }}>
    <div style={{ padding: "24px 20px 16px" }}>
      <div style={{ color: COLORS.gray, fontSize: 11, letterSpacing: 1.5, textTransform: "uppercase" }}>Personal</div>
      <div style={{ color: COLORS.white, fontFamily: "'Bebas Neue', sans-serif", fontSize: 32, letterSpacing: 1 }}>RECORDS</div>
    </div>
    <div style={{ padding: "0 20px" }}>
      {[
        { lift: "Squat", pr: "265 lbs", date: "Apr 14", prev: "245 lbs", badge: "ALL TIME" },
        { lift: "Deadlift", pr: "315 lbs", date: "Apr 8", prev: "300 lbs", badge: "ALL TIME" },
        { lift: "Bench Press", pr: "205 lbs", date: "Mar 22", prev: "195 lbs", badge: "3-MONTH" },
        { lift: "OHP", pr: "135 lbs", date: "Apr 1", prev: "125 lbs", badge: "ALL TIME" },
        { lift: "Barbell Row", pr: "185 lbs", date: "Mar 30", prev: "175 lbs", badge: "ALL TIME" },
      ].map((r, i) => (
        <div key={i} style={{
          background: COLORS.surface, border: `1px solid ${COLORS.border}`,
          borderRadius: 16, padding: "18px 20px", marginBottom: 10,
          display: "flex", justifyContent: "space-between", alignItems: "center"
        }}>
          <div>
            <div style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 6 }}>
              <VoltBadge>{r.badge}</VoltBadge>
            </div>
            <div style={{ color: COLORS.white, fontFamily: "'Bebas Neue', sans-serif", fontSize: 22, letterSpacing: 0.5 }}>{r.lift}</div>
            <div style={{ color: COLORS.gray, fontSize: 12 }}>{r.date} · Prev: {r.prev}</div>
          </div>
          <div style={{ textAlign: "right" }}>
            <div style={{ color: COLORS.volt, fontFamily: "'Bebas Neue', sans-serif", fontSize: 30, letterSpacing: 1 }}>{r.pr.split(" ")[0]}</div>
            <div style={{ color: COLORS.gray, fontSize: 12 }}>lbs</div>
          </div>
        </div>
      ))}
    </div>
  </div>
);

// ── Bottom Nav ───────────────────────────────────────────────────
const NAV = [
  { id: "dashboard", icon: "⬡", label: "Home" },
  { id: "workout", icon: "◈", label: "Workout" },
  { id: "analytics", icon: "▦", label: "Analytics" },
  { id: "records", icon: "◆", label: "Records" },
  { id: "trainer", icon: "◉", label: "Clients" },
];

// ── App Shell ────────────────────────────────────────────────────
export default function App() {
  const [page, setPage] = useState("dashboard");

  const pages = { dashboard: Dashboard, workout: Workout, analytics: Analytics, records: Records, trainer: Trainer };
  const Page = pages[page];

  return (
    <>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Bebas+Neue&family=DM+Sans:wght@400;600;700&display=swap');
        * { box-sizing: border-box; margin: 0; padding: 0; }
        ::-webkit-scrollbar { width: 0; }
        input { outline: none; }
        @keyframes pulse { 0%,100%{opacity:0.3;transform:scale(0.8)} 50%{opacity:1;transform:scale(1)} }
      `}</style>
      <div style={{
        background: COLORS.bg, minHeight: "100vh", maxWidth: 430,
        margin: "0 auto", fontFamily: "'DM Sans', sans-serif",
        color: COLORS.white, position: "relative", overflowX: "hidden",
      }}>
        {/* VOLT wordmark */}
        <div style={{
          position: "sticky", top: 0, zIndex: 100,
          background: `${COLORS.bg}ee`, backdropFilter: "blur(12px)",
          borderBottom: `1px solid ${COLORS.border}`,
          padding: "10px 20px", display: "flex", alignItems: "center", justifyContent: "space-between"
        }}>
          <div style={{ fontFamily: "'Bebas Neue', sans-serif", fontSize: 22, letterSpacing: 4, color: COLORS.volt }}>
            VOLT<span style={{ color: COLORS.white }}>AI</span>
          </div>
          <div style={{
            background: COLORS.voltGlow, border: `1px solid ${COLORS.volt}33`,
            borderRadius: 20, padding: "3px 10px",
            display: "flex", alignItems: "center", gap: 5
          }}>
            <div style={{ width: 6, height: 6, borderRadius: "50%", background: COLORS.volt }} />
            <span style={{ color: COLORS.volt, fontSize: 11, fontWeight: 700, letterSpacing: 0.5 }}>AI ACTIVE</span>
          </div>
        </div>

        {/* Page */}
        <div style={{ minHeight: "calc(100vh - 56px - 60px)", overflowY: "auto" }}>
          <Page />
        </div>

        {/* Bottom nav */}
        <div style={{
          position: "fixed", bottom: 0, left: "50%", transform: "translateX(-50%)",
          width: "100%", maxWidth: 430,
          background: `${COLORS.bg}f0`, backdropFilter: "blur(16px)",
          borderTop: `1px solid ${COLORS.border}`,
          display: "flex", padding: "8px 0 16px",
          zIndex: 200,
        }}>
          {NAV.map(n => (
            <button
              key={n.id}
              onClick={() => setPage(n.id)}
              style={{
                flex: 1, background: "none", border: "none",
                display: "flex", flexDirection: "column", alignItems: "center", gap: 3,
                cursor: "pointer", padding: "4px 0",
              }}
            >
              <div style={{
                fontSize: 18,
                color: page === n.id ? COLORS.volt : COLORS.grayLight,
                transition: "color 0.15s",
                filter: page === n.id ? `drop-shadow(0 0 6px ${COLORS.volt})` : "none",
              }}>{n.icon}</div>
              <div style={{
                fontSize: 10, letterSpacing: 0.5, fontWeight: 700,
                color: page === n.id ? COLORS.volt : COLORS.grayLight,
              }}>{n.label}</div>
            </button>
          ))}
        </div>
      </div>
    </>
  );
}
