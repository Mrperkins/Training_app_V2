import { useState } from "react";

const C = {
  bg: "#060608", surface: "#0e0e12", surfaceAlt: "#141418", surfaceHov: "#1a1a20",
  border: "#1c1c24", borderLight: "#252530",
  volt: "#C8FF00", voltDim: "#8fb300", voltGlow: "rgba(200,255,0,0.10)", voltGlow2: "rgba(200,255,0,0.04)",
  white: "#F4F4F6", gray: "#6b6b7a", grayMid: "#3a3a48",
  red: "#FF4444", redGlow: "rgba(255,68,68,0.10)",
  orange: "#FF9500", blue: "#4A8FFF", blueGlow: "rgba(74,143,255,0.10)",
  green: "#00D084", purple: "#A855F7",
};

// ── Micro Components ─────────────────────────────────────────────
const Tag = ({ children, color = C.volt }) => (
  <span style={{
    background: `${color}18`, border: `1px solid ${color}44`, color,
    fontSize: 10, fontWeight: 700, letterSpacing: 1.2, textTransform: "uppercase",
    padding: "2px 7px", borderRadius: 3, fontFamily: "'Bebas Neue', sans-serif",
    whiteSpace: "nowrap",
  }}>{children}</span>
);

const Avatar = ({ name, size = 40, color = C.volt }) => (
  <div style={{
    width: size, height: size, borderRadius: "50%", flexShrink: 0,
    background: `linear-gradient(135deg, ${color}22, ${color}08)`,
    border: `1.5px solid ${color}55`,
    display: "flex", alignItems: "center", justifyContent: "center",
    fontFamily: "'Bebas Neue', sans-serif", fontSize: size * 0.34, color, letterSpacing: 0.5,
  }}>{name.split(" ").map(n => n[0]).join("").slice(0,2)}</div>
);

const Bar = ({ pct, color = C.volt, height = 4 }) => (
  <div style={{ background: C.surfaceAlt, borderRadius: height, height, overflow: "hidden" }}>
    <div style={{
      height: "100%", borderRadius: height, width: `${Math.min(100, Math.max(0, pct * 100))}%`,
      background: `linear-gradient(90deg, ${color}88, ${color})`, transition: "width 0.5s ease",
    }} />
  </div>
);

const ScoreRing = ({ score, max = 10, size = 64, color = C.volt, label }) => {
  const r = (size - 6) / 2;
  const circ = 2 * Math.PI * r;
  const pct = score / max;
  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 4 }}>
      <svg width={size} height={size} style={{ transform: "rotate(-90deg)" }}>
        <circle cx={size/2} cy={size/2} r={r} fill="none" stroke={C.border} strokeWidth={5} />
        <circle cx={size/2} cy={size/2} r={r} fill="none" stroke={color} strokeWidth={5}
          strokeLinecap="round" strokeDasharray={circ} strokeDashoffset={circ * (1 - pct)} />
        <foreignObject x={0} y={0} width={size} height={size} style={{ transform: "rotate(90deg)" }}>
          <div style={{ width: size, height: size, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center" }}>
            <span style={{ color, fontFamily: "'Bebas Neue', sans-serif", fontSize: size * 0.28, lineHeight: 1 }}>{score}</span>
            <span style={{ color: C.gray, fontSize: 9 }}>/{max}</span>
          </div>
        </foreignObject>
      </svg>
      {label && <span style={{ color: C.gray, fontSize: 10, textAlign: "center", maxWidth: 64 }}>{label}</span>}
    </div>
  );
};

const SectionLabel = ({ children }) => (
  <div style={{ color: C.gray, fontSize: 10, letterSpacing: 1.6, textTransform: "uppercase", marginBottom: 10, marginTop: 4 }}>{children}</div>
);

const Card = ({ children, style = {} }) => (
  <div style={{ background: C.surface, border: `1px solid ${C.border}`, borderRadius: 14, padding: 16, ...style }}>
    {children}
  </div>
);

const Row = ({ label, value, accent }) => (
  <div style={{ display: "flex", justifyContent: "space-between", padding: "10px 0", borderBottom: `1px solid ${C.border}` }}>
    <span style={{ color: C.gray, fontSize: 13 }}>{label}</span>
    <span style={{ color: accent || C.white, fontSize: 13, fontWeight: 700 }}>{value}</span>
  </div>
);

const SelectGrid = ({ options, selected, onSelect, color = C.volt, multi = false }) => (
  <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
    {options.map(opt => {
      const isOn = multi ? (selected || []).includes(opt) : selected === opt;
      return (
        <button key={opt} onClick={() => {
          if (multi) {
            const cur = selected || [];
            onSelect(isOn ? cur.filter(x => x !== opt) : [...cur, opt]);
          } else { onSelect(opt); }
        }} style={{
          background: isOn ? `${color}18` : C.surfaceAlt,
          border: `1px solid ${isOn ? color : C.border}`,
          color: isOn ? color : C.gray,
          borderRadius: 8, padding: "7px 12px", fontSize: 12, fontWeight: isOn ? 700 : 400,
          cursor: "pointer", fontFamily: "'DM Sans', sans-serif",
        }}>{opt}</button>
      );
    })}
  </div>
);

const ScaleInput = ({ value, onChange, low = "None", high = "Severe", max = 10, color = C.volt }) => (
  <div>
    <input type="range" min={0} max={max} value={value || 0} onChange={e => onChange(Number(e.target.value))}
      style={{ width: "100%", accentColor: color, cursor: "pointer" }} />
    <div style={{ display: "flex", justifyContent: "space-between", marginTop: 2 }}>
      <span style={{ color: C.gray, fontSize: 10 }}>{low}</span>
      <span style={{ color, fontFamily: "'Bebas Neue', sans-serif", fontSize: 16 }}>{value || 0}</span>
      <span style={{ color: C.gray, fontSize: 10 }}>{high}</span>
    </div>
  </div>
);

// ── Assessment Definitions ───────────────────────────────────────
const ASSESSMENTS = {
  "NASM OPT": {
    icon: "◈", color: C.volt,
    desc: "NASM Optimum Performance Training — postural, movement, and strength baseline",
    sections: [
      {
        name: "Static Postural Assessment",
        fields: [
          { key: "headPosition",   label: "Head/Neck Position",        type: "select", options: ["Neutral","Forward Head","Lateral Tilt","Rotation"] },
          { key: "shoulders",      label: "Shoulder Level",            type: "select", options: ["Level","Elevated (R)","Elevated (L)","Rounded","Protracted"] },
          { key: "spine",          label: "Spinal Curvature",          type: "select", options: ["Neutral","Kyphosis","Lordosis","Scoliosis (R)","Scoliosis (L)"] },
          { key: "hips",           label: "Hip Level",                 type: "select", options: ["Level","Elevated (R)","Elevated (L)","Anterior Tilt","Posterior Tilt"] },
          { key: "knees",          label: "Knee Alignment",            type: "select", options: ["Neutral","Valgus","Varus","Hyperextension"] },
          { key: "feet",           label: "Foot/Ankle",                type: "select", options: ["Neutral","Pronation","Supination","Toe-Out","Toe-In"] },
        ]
      },
      {
        name: "Overhead Squat Assessment (OHSA)",
        fields: [
          { key: "ohsaArms",   label: "Arms Fall Forward",      type: "boolean" },
          { key: "ohsaTrunk",  label: "Trunk Excessive Lean",   type: "boolean" },
          { key: "ohsaKnee",   label: "Knee Valgus / Varus",    type: "boolean" },
          { key: "ohsaFeet",   label: "Feet Turn Out",          type: "boolean" },
          { key: "ohsaHeels",  label: "Heels Rise",             type: "boolean" },
          { key: "ohsaScore",  label: "Overall OHSA Score",     type: "scale", max: 10 },
        ]
      },
      {
        name: "Cardiorespiratory & Strength Baseline",
        fields: [
          { key: "pushUps",      label: "Push-ups (max reps)",        type: "number", placeholder: "e.g. 24" },
          { key: "sitToStand",   label: "Sit-to-Stand (30s)",         type: "number", placeholder: "e.g. 15" },
          { key: "plankTime",    label: "Plank Hold (seconds)",       type: "number", placeholder: "e.g. 60" },
          { key: "vo2",          label: "Est. VO₂ Max (ml/kg/min)",   type: "number", placeholder: "e.g. 42" },
          { key: "restingHR",    label: "Resting Heart Rate (bpm)",   type: "number", placeholder: "e.g. 68" },
        ]
      }
    ]
  },
  "FMS": {
    icon: "◇", color: C.blue,
    desc: "Functional Movement Screen — 7 movement pattern scores (0–3 each)",
    sections: [
      {
        name: "7 Movement Patterns",
        fields: [
          { key: "deepSquat",      label: "Deep Squat",             type: "fms" },
          { key: "hurdleStep",     label: "Hurdle Step",            type: "fms" },
          { key: "inlineLunge",    label: "Inline Lunge",           type: "fms" },
          { key: "shoulderMob",    label: "Shoulder Mobility",      type: "fms" },
          { key: "activeSLR",      label: "Active Straight Leg Raise", type: "fms" },
          { key: "trunkStability", label: "Trunk Stability Push-up",type: "fms" },
          { key: "rotaryStability",label: "Rotary Stability",       type: "fms" },
        ]
      },
      {
        name: "Pain & Asymmetry",
        fields: [
          { key: "painScreenPositive", label: "Pain Screen Positive?",   type: "boolean" },
          { key: "asymmetry",          label: "Movement Asymmetry?",     type: "boolean" },
          { key: "asymmetryNotes",     label: "Asymmetry Notes",         type: "text",   placeholder: "e.g. R shoulder 1, L shoulder 2" },
        ]
      }
    ]
  },
  "PAR-Q+": {
    icon: "◉", color: C.orange,
    desc: "Physical Activity Readiness Questionnaire — health clearance & contraindications",
    sections: [
      {
        name: "Section 1 — General Health",
        fields: [
          { key: "heartCondition",   label: "Heart condition diagnosed by doctor?",  type: "boolean" },
          { key: "chestPain",        label: "Chest pain during physical activity?",  type: "boolean" },
          { key: "dizziness",        label: "Dizziness or loss of consciousness?",   type: "boolean" },
          { key: "boneJoint",        label: "Bone/joint problem aggravated by PA?",  type: "boolean" },
          { key: "bloodPressure",    label: "Blood pressure medication?",            type: "boolean" },
          { key: "otherReason",      label: "Other reason to avoid PA?",             type: "boolean" },
        ]
      },
      {
        name: "Section 2 — Chronic Conditions",
        fields: [
          { key: "diabetes",         label: "Type 1 or 2 Diabetes",            type: "boolean" },
          { key: "hypertension",     label: "Hypertension (High BP)",          type: "boolean" },
          { key: "arthritis",        label: "Arthritis / Joint Disease",        type: "boolean" },
          { key: "osteoporosis",     label: "Osteoporosis",                    type: "boolean" },
          { key: "asthma",           label: "Asthma / Respiratory Condition",  type: "boolean" },
          { key: "chronicPain",      label: "Chronic Pain Condition",          type: "boolean" },
          { key: "neurologicalCond", label: "Neurological Condition",          type: "boolean" },
          { key: "conditionNotes",   label: "Condition Details",               type: "text",    placeholder: "Describe any conditions above..." },
        ]
      },
      {
        name: "Section 3 — Limitations",
        fields: [
          { key: "mobilityLimit",    label: "Mobility Limitations",           type: "boolean" },
          { key: "mobilityNotes",    label: "Mobility Notes",                 type: "text",    placeholder: "e.g. L knee ROM limited post-surgery" },
          { key: "painLevel",        label: "Current Resting Pain Level",     type: "scale",   max: 10 },
          { key: "clearanceObtained",label: "Medical Clearance Obtained?",   type: "boolean" },
        ]
      }
    ]
  },
  "Y-Balance Test": {
    icon: "△", color: C.green,
    desc: "Dynamic balance & functional symmetry — anterior, posteromedial, posterolateral reach",
    sections: [
      {
        name: "Right Leg",
        fields: [
          { key: "rAnt",  label: "Anterior Reach (cm)",         type: "number", placeholder: "e.g. 68" },
          { key: "rPM",   label: "Posteromedial Reach (cm)",    type: "number", placeholder: "e.g. 97" },
          { key: "rPL",   label: "Posterolateral Reach (cm)",   type: "number", placeholder: "e.g. 91" },
          { key: "rLimb", label: "Right Limb Length (cm)",      type: "number", placeholder: "e.g. 94" },
        ]
      },
      {
        name: "Left Leg",
        fields: [
          { key: "lAnt",  label: "Anterior Reach (cm)",         type: "number", placeholder: "e.g. 65" },
          { key: "lPM",   label: "Posteromedial Reach (cm)",    type: "number", placeholder: "e.g. 94" },
          { key: "lPL",   label: "Posterolateral Reach (cm)",   type: "number", placeholder: "e.g. 89" },
          { key: "lLimb", label: "Left Limb Length (cm)",       type: "number", placeholder: "e.g. 93" },
        ]
      }
    ]
  },
  "Flexibility / ROM": {
    icon: "◌", color: C.purple,
    desc: "Range of motion assessment across major joints (goniometry-based)",
    sections: [
      {
        name: "Upper Body ROM",
        fields: [
          { key: "shoulderFlex",  label: "Shoulder Flexion (°)",          type: "number", placeholder: "Normal: 180°" },
          { key: "shoulderAbd",   label: "Shoulder Abduction (°)",        type: "number", placeholder: "Normal: 180°" },
          { key: "shoulderER",    label: "Shoulder External Rotation (°)",type: "number", placeholder: "Normal: 90°" },
          { key: "elbowFlex",     label: "Elbow Flexion (°)",             type: "number", placeholder: "Normal: 145°" },
          { key: "cervicalRot",   label: "Cervical Rotation (°)",         type: "number", placeholder: "Normal: 80°" },
        ]
      },
      {
        name: "Lower Body ROM",
        fields: [
          { key: "hipFlex",       label: "Hip Flexion (°)",        type: "number", placeholder: "Normal: 120°" },
          { key: "hipExt",        label: "Hip Extension (°)",      type: "number", placeholder: "Normal: 30°" },
          { key: "kneeFlex",      label: "Knee Flexion (°)",       type: "number", placeholder: "Normal: 135°" },
          { key: "ankleDorsi",    label: "Ankle Dorsiflexion (°)", type: "number", placeholder: "Normal: 20°" },
          { key: "hamstring",     label: "Hamstring Flexibility",  type: "select", options: ["Normal","Mild Tightness","Moderate Tightness","Severe Tightness"] },
        ]
      }
    ]
  },
  "Disability / Adaptive": {
    icon: "◎", color: C.orange,
    desc: "Adaptive fitness intake — identify contraindications, accommodations, and modified programming needs",
    sections: [
      {
        name: "Functional Classification",
        fields: [
          { key: "mobilityAid",     label: "Mobility Aid Used",            type: "select", options: ["None","Cane","Walker","Wheelchair (Manual)","Wheelchair (Power)","Prosthetic"] },
          { key: "upperLimb",       label: "Upper Limb Involvement",       type: "select", options: ["Full Function","Partial (R)","Partial (L)","Partial (Both)","Limited (R)","Limited (L)","Limited (Both)"] },
          { key: "lowerLimb",       label: "Lower Limb Involvement",       type: "select", options: ["Full Function","Partial (R)","Partial (L)","Partial (Both)","Limited (R)","Limited (L)","Limited (Both)","Non-ambulatory"] },
          { key: "condition",       label: "Primary Condition",            type: "multi",  options: ["ALS","Cerebral Palsy","MS","SCI — Complete","SCI — Incomplete","Amputation","Stroke","TBI","Parkinson's","Autism Spectrum","Other"] },
        ]
      },
      {
        name: "Exercise Contraindications",
        fields: [
          { key: "contraindications", label: "Contraindicated Activities", type: "multi", options: ["Overhead Press","Ballistic Movements","High Impact","Loaded Spine","Prone Position","Supine Position","Standing Balance","Contact Sport","Max Exertion"] },
          { key: "spasticity",        label: "Spasticity / Tone Issues",   type: "boolean" },
          { key: "autonomic",         label: "Autonomic Dysreflexia Risk",  type: "boolean" },
          { key: "painTriggers",      label: "Movement Pain Triggers",      type: "text",   placeholder: "Describe specific painful movements..." },
        ]
      },
      {
        name: "Accommodations Needed",
        fields: [
          { key: "equipment",         label: "Equipment Accommodations",   type: "multi", options: ["Resistance Bands","Cable Machine","Seated Options","Parallel Bars","Mat Work Only","Aquatic","Smith Machine","Pulley Assist"] },
          { key: "communication",     label: "Communication Needs",        type: "multi", options: ["Visual Cues","Tactile Cues","Large Print","ASL/Interpreter","Simple Language","None"] },
          { key: "assistanceLevel",   label: "Assistance Level Required",  type: "select", options: ["Independent","Supervision Only","Minimal Assist","Moderate Assist","Maximum Assist"] },
          { key: "additionalNotes",   label: "Additional Notes",           type: "text",   placeholder: "Any other important considerations..." },
        ]
      }
    ]
  },
};

const PROGRAM_TEMPLATES = [
  { id: "ppl", name: "Push / Pull / Legs", days: "6x/wk", level: "Intermediate", focus: "Hypertrophy" },
  { id: "ul",  name: "Upper / Lower Split", days: "4x/wk", level: "Intermediate", focus: "Strength + Size" },
  { id: "fb",  name: "Full Body 3x",        days: "3x/wk", level: "Beginner",     focus: "General Fitness" },
  { id: "5x5", name: "5×5 Strength",        days: "3x/wk", level: "All levels",   focus: "Strength" },
  { id: "ph",  name: "PHUL",                days: "4x/wk", level: "Intermediate", focus: "Power + Hypertrophy" },
  { id: "adaptive", name: "Adaptive Program", days: "Custom", level: "All", focus: "Adaptive / Disability" },
  { id: "custom", name: "Build from Scratch", days: "Custom", level: "Custom",   focus: "Custom" },
];

const CLIENTS = [
  {
    id: 1, name: "Marcus Johnson", goal: "Hypertrophy", adherence: 94, streak: 11,
    lastSeen: "Today", status: "on-track", accentColor: C.volt,
    assessments: { "NASM OPT": { ohsaScore: 7, pushUps: 28, plankTime: 75 }, "FMS": { deepSquat: 2, hurdleStep: 2, inlineLunge: 3 } },
    currentPlan: { name: "Push/Pull/Legs", week: 6, totalWeeks: 12 },
  },
  {
    id: 2, name: "Keisha Thompson", goal: "Fat Loss + Tone", adherence: 79, streak: 4,
    lastSeen: "Yesterday", status: "on-track", accentColor: C.blue,
    assessments: { "PAR-Q+": { heartCondition: false, diabetes: false } },
    currentPlan: { name: "Full Body 3x", week: 3, totalWeeks: 8 },
  },
  {
    id: 3, name: "Priya Sharma", goal: "General Fitness", adherence: 58, streak: 0,
    lastSeen: "5 days ago", status: "at-risk", accentColor: C.red,
    assessments: {},
    currentPlan: null,
  },
];

// ── API Helper ───────────────────────────────────────────────────
const callAI = async (systemPrompt, userPrompt) => {
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: "claude-sonnet-4-20250514", max_tokens: 1000,
      system: systemPrompt,
      messages: [{ role: "user", content: userPrompt }]
    })
  });
  const data = await res.json();
  return data.content?.[0]?.text || "";
};

// ── SCREEN: Roster ───────────────────────────────────────────────
const RosterScreen = ({ onSelect, onAdd }) => (
  <div style={{ padding: "0 0 20px" }}>
    <div style={{ padding: "22px 20px 16px" }}>
      <div style={{ color: C.gray, fontSize: 11, letterSpacing: 1.5, textTransform: "uppercase" }}>VOLT Trainer</div>
      <div style={{ color: C.white, fontFamily: "'Bebas Neue', sans-serif", fontSize: 34, letterSpacing: 1.5, lineHeight: 1 }}>
        CLIENT<br /><span style={{ color: C.volt }}>ROSTER</span>
      </div>
    </div>
    <div style={{ padding: "0 20px" }}>
      {CLIENTS.map((c) => (
        <div key={c.id} onClick={() => onSelect(c)} style={{
          background: C.surface, border: `1px solid ${C.border}`, borderRadius: 16,
          padding: 16, marginBottom: 10, cursor: "pointer", position: "relative", overflow: "hidden",
        }}>
          <div style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: 3, background: c.accentColor, borderRadius: "16px 0 0 16px" }} />
          <div style={{ paddingLeft: 8, display: "flex", gap: 12, alignItems: "center" }}>
            <Avatar name={c.name} size={46} color={c.accentColor} />
            <div style={{ flex: 1 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <div style={{ color: C.white, fontSize: 15, fontWeight: 700 }}>{c.name}</div>
                <Tag color={c.status === "at-risk" ? C.red : c.accentColor}>{c.status === "at-risk" ? "At Risk" : "Active"}</Tag>
              </div>
              <div style={{ color: C.gray, fontSize: 12, marginTop: 2 }}>{c.goal} · Last: {c.lastSeen}</div>
              <div style={{ marginTop: 8 }}>
                <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 4 }}>
                  <span style={{ color: C.gray, fontSize: 11 }}>Adherence</span>
                  <span style={{ color: c.adherence >= 80 ? C.volt : C.orange, fontSize: 11, fontWeight: 700 }}>{c.adherence}%</span>
                </div>
                <Bar pct={c.adherence / 100} color={c.adherence >= 80 ? C.volt : C.orange} />
              </div>
              <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
                <span style={{ color: C.gray, fontSize: 11 }}>🔥 {c.streak}d</span>
                {c.currentPlan
                  ? <Tag color={C.blue}>Wk {c.currentPlan.week}/{c.currentPlan.totalWeeks}</Tag>
                  : <Tag color={C.orange}>No Plan</Tag>}
                {Object.keys(c.assessments).length === 0 && <Tag color={C.red}>No Assessment</Tag>}
              </div>
            </div>
          </div>
        </div>
      ))}
      <button onClick={onAdd} style={{
        width: "100%", background: "none", border: `1.5px dashed ${C.borderLight}`,
        borderRadius: 16, padding: 18, color: C.gray, fontSize: 14, fontWeight: 600,
        cursor: "pointer", fontFamily: "'DM Sans', sans-serif",
      }}>+ Add New Client</button>
    </div>
  </div>
);

// ── SCREEN: Add Client (8-Step) ──────────────────────────────────
const AddClientScreen = ({ onBack }) => {
  const [step, setStep] = useState(0);
  const [form, setForm] = useState({ name:"", age:"", weight:"", height:"", goal:"", experience:"", injuries:"", selectedAssessments:[] });
  const [assessmentData, setAssessmentData] = useState({});
  const [activeAssessment, setActiveAssessment] = useState(null);
  const [activeSection, setActiveSection] = useState(0);
  const [planChoice, setPlanChoice] = useState(null);
  const [aiPlan, setAiPlan] = useState("");
  const [aiLoading, setAiLoading] = useState(false);
  const [pushed, setPushed] = useState(false);

  const set = (k, v) => setForm(p => ({...p, [k]: v}));
  const setField = (aKey, fieldKey, val) =>
    setAssessmentData(p => ({ ...p, [aKey]: { ...(p[aKey]||{}), [fieldKey]: val } }));
  const getField = (aKey, fieldKey) => assessmentData[aKey]?.[fieldKey];

  const goals = ["Hypertrophy","Fat Loss","Powerlifting","General Fitness","Athletic Performance","Endurance","Adaptive / Disability"];
  const experience = ["Beginner (0–1 yr)","Novice (1–2 yrs)","Intermediate (2–4 yrs)","Advanced (4+ yrs)","Athlete"];

  const generateAIPlan = async () => {
    setAiLoading(true);
    const asmtSummary = form.selectedAssessments.map(a => {
      const d = assessmentData[a] || {};
      return `${a}: ${Object.entries(d).map(([k,v]) => `${k}=${v}`).join(", ")}`;
    }).join("\n");

    const prompt = `Client profile:
Name: ${form.name}, Age: ${form.age}, Weight: ${form.weight}, Height: ${form.height}
Goal: ${form.goal}, Experience: ${form.experience}
Injuries/Limitations: ${form.injuries || "None reported"}
Assessment Data:
${asmtSummary || "No assessments completed"}
Selected Template: ${planChoice || "None"}

Generate a personalized 12-week training program recommendation. Include:
1. Phase structure (3 phases × 4 weeks)
2. Weekly schedule with day-by-day breakdown
3. Key exercise selections and why (based on assessment findings)
4. Progressive overload strategy
5. Any specific modifications or contraindications to address
6. Recovery and mobility recommendations

Be specific, evidence-based, and practical. Format clearly.`;

    const txt = await callAI(
      "You are VOLT AI, an elite certified personal trainer and strength coach. Generate precise, evidence-based periodized training programs. Cite assessment findings when making programming decisions.",
      prompt
    ).catch(() => "Unable to generate plan. Please try again.");
    setAiPlan(txt);
    setAiLoading(false);
  };

  const renderField = (assessmentKey, field) => {
    const val = getField(assessmentKey, field.key);
    if (field.type === "select") return (
      <div key={field.key} style={{ marginBottom: 14 }}>
        <div style={{ color: C.gray, fontSize: 11, letterSpacing: 1.1, textTransform: "uppercase", marginBottom: 6 }}>{field.label}</div>
        <SelectGrid options={field.options} selected={val} onSelect={v => setField(assessmentKey, field.key, v)} color={ASSESSMENTS[assessmentKey]?.color} />
      </div>
    );
    if (field.type === "multi") return (
      <div key={field.key} style={{ marginBottom: 14 }}>
        <div style={{ color: C.gray, fontSize: 11, letterSpacing: 1.1, textTransform: "uppercase", marginBottom: 6 }}>{field.label}</div>
        <SelectGrid options={field.options} selected={val || []} onSelect={v => setField(assessmentKey, field.key, v)} color={ASSESSMENTS[assessmentKey]?.color} multi />
      </div>
    );
    if (field.type === "boolean") return (
      <div key={field.key} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "10px 0", borderBottom: `1px solid ${C.border}` }}>
        <span style={{ color: C.white, fontSize: 13 }}>{field.label}</span>
        <div style={{ display: "flex", gap: 6 }}>
          {["Yes","No"].map(opt => (
            <button key={opt} onClick={() => setField(assessmentKey, field.key, opt === "Yes")}
              style={{
                background: val === (opt === "Yes") ? `${ASSESSMENTS[assessmentKey]?.color}22` : C.surfaceAlt,
                border: `1px solid ${val === (opt === "Yes") ? ASSESSMENTS[assessmentKey]?.color : C.border}`,
                color: val === (opt === "Yes") ? ASSESSMENTS[assessmentKey]?.color : C.gray,
                borderRadius: 6, padding: "5px 12px", fontSize: 12, fontWeight: 700, cursor: "pointer",
              }}>{opt}</button>
          ))}
        </div>
      </div>
    );
    if (field.type === "scale") return (
      <div key={field.key} style={{ marginBottom: 14 }}>
        <div style={{ color: C.gray, fontSize: 11, letterSpacing: 1.1, textTransform: "uppercase", marginBottom: 8 }}>{field.label}</div>
        <ScaleInput value={val} onChange={v => setField(assessmentKey, field.key, v)} max={field.max} color={ASSESSMENTS[assessmentKey]?.color} />
      </div>
    );
    if (field.type === "fms") return (
      <div key={field.key} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "10px 0", borderBottom: `1px solid ${C.border}` }}>
        <span style={{ color: C.white, fontSize: 13 }}>{field.label}</span>
        <div style={{ display: "flex", gap: 4 }}>
          {[0,1,2,3].map(n => (
            <button key={n} onClick={() => setField(assessmentKey, field.key, n)} style={{
              width: 32, height: 32, borderRadius: 6,
              background: val === n ? `${C.blue}33` : C.surfaceAlt,
              border: `1px solid ${val === n ? C.blue : C.border}`,
              color: val === n ? C.blue : C.gray,
              fontFamily: "'Bebas Neue', sans-serif", fontSize: 16, cursor: "pointer",
            }}>{n}</button>
          ))}
        </div>
      </div>
    );
    if (field.type === "text") return (
      <div key={field.key} style={{ marginBottom: 14 }}>
        <div style={{ color: C.gray, fontSize: 11, letterSpacing: 1.1, textTransform: "uppercase", marginBottom: 6 }}>{field.label}</div>
        <textarea placeholder={field.placeholder} value={val || ""} onChange={e => setField(assessmentKey, field.key, e.target.value)}
          rows={2} style={{
            width: "100%", background: C.surfaceAlt, border: `1px solid ${C.border}`,
            borderRadius: 10, padding: "10px 12px", color: C.white, fontSize: 13,
            fontFamily: "'DM Sans', sans-serif", outline: "none", resize: "none",
          }} />
      </div>
    );
    return (
      <div key={field.key} style={{ marginBottom: 14 }}>
        <div style={{ color: C.gray, fontSize: 11, letterSpacing: 1.1, textTransform: "uppercase", marginBottom: 6 }}>{field.label}</div>
        <input type="number" placeholder={field.placeholder} value={val || ""} onChange={e => setField(assessmentKey, field.key, e.target.value)}
          style={{
            width: "100%", background: C.surfaceAlt, border: `1px solid ${C.border}`,
            borderRadius: 10, padding: "11px 14px", color: C.white, fontSize: 14,
            fontFamily: "'DM Sans', sans-serif", outline: "none",
          }} />
      </div>
    );
  };

  const STEPS = [
    {
      title: "Client Info", subtitle: "Basic profile",
      content: (
        <div>
          {[["Full Name","name","text","e.g. Alex Rivera"],["Age","age","number","e.g. 28"],["Weight","weight","text","e.g. 175 lbs"],["Height","height","text","e.g. 5'10\""]].map(([l,k,t,p]) => (
            <div key={k} style={{ marginBottom: 14 }}>
              <div style={{ color: C.gray, fontSize: 11, letterSpacing: 1.2, textTransform: "uppercase", marginBottom: 6 }}>{l}</div>
              <input type={t} placeholder={p} value={form[k]} onChange={e => set(k, e.target.value)} style={{ width: "100%", background: C.surfaceAlt, border: `1px solid ${C.border}`, borderRadius: 10, padding: "11px 14px", color: C.white, fontSize: 14, fontFamily: "'DM Sans', sans-serif", outline: "none" }} />
            </div>
          ))}
        </div>
      )
    },
    {
      title: "Training Goal", subtitle: "Primary objective",
      content: (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {goals.map(g => (
            <button key={g} onClick={() => set("goal", g)} style={{
              background: form.goal === g ? C.voltGlow2 : C.surface, border: `1px solid ${form.goal === g ? C.volt : C.border}`,
              borderRadius: 12, padding: "14px 16px", cursor: "pointer",
              display: "flex", justifyContent: "space-between", alignItems: "center", fontFamily: "'DM Sans', sans-serif",
            }}>
              <div style={{ textAlign: "left" }}>
                <div style={{ color: form.goal === g ? C.volt : C.white, fontSize: 14, fontWeight: 700 }}>{g}</div>
              </div>
              {form.goal === g && <span style={{ color: C.volt, fontSize: 18 }}>✓</span>}
            </button>
          ))}
        </div>
      )
    },
    {
      title: "Experience & History", subtitle: "Training background",
      content: (
        <div>
          <SectionLabel>Training Experience</SectionLabel>
          <div style={{ display: "flex", flexDirection: "column", gap: 8, marginBottom: 20 }}>
            {experience.map(e => (
              <button key={e} onClick={() => set("experience", e)} style={{
                background: form.experience === e ? C.voltGlow2 : C.surface, border: `1px solid ${form.experience === e ? C.volt : C.border}`,
                borderRadius: 10, padding: "12px 14px", cursor: "pointer",
                display: "flex", justifyContent: "space-between", alignItems: "center", fontFamily: "'DM Sans', sans-serif",
              }}>
                <span style={{ color: form.experience === e ? C.volt : C.white, fontSize: 13, fontWeight: 600 }}>{e}</span>
                {form.experience === e && <span style={{ color: C.volt }}>✓</span>}
              </button>
            ))}
          </div>
          <SectionLabel>Injuries / Limitations</SectionLabel>
          <textarea placeholder="Describe any current or past injuries, surgeries, pain, or physical limitations..." value={form.injuries} onChange={e => set("injuries", e.target.value)} rows={3} style={{ width: "100%", background: C.surfaceAlt, border: `1px solid ${C.border}`, borderRadius: 10, padding: "11px 14px", color: C.white, fontSize: 13, fontFamily: "'DM Sans', sans-serif", outline: "none", resize: "none" }} />
        </div>
      )
    },
    {
      title: "Select Assessments", subtitle: "Choose validated assessments to run",
      content: (
        <div>
          <div style={{ background: C.voltGlow2, border: `1px solid ${C.volt}22`, borderRadius: 12, padding: "12px 14px", marginBottom: 16 }}>
            <div style={{ color: C.voltDim, fontSize: 12, lineHeight: 1.6 }}>
              ⚡ Assessments you complete here will be used by VOLT AI to generate a fully personalized training program. Select all that apply.
            </div>
          </div>
          {Object.entries(ASSESSMENTS).map(([name, meta]) => {
            const selected = form.selectedAssessments.includes(name);
            return (
              <button key={name} onClick={() => {
                const cur = form.selectedAssessments;
                set("selectedAssessments", selected ? cur.filter(x => x !== name) : [...cur, name]);
              }} style={{
                width: "100%", background: selected ? `${meta.color}08` : C.surface,
                border: `1px solid ${selected ? meta.color : C.border}`,
                borderRadius: 12, padding: "14px 16px", cursor: "pointer", marginBottom: 8,
                display: "flex", gap: 12, alignItems: "flex-start", textAlign: "left", fontFamily: "'DM Sans', sans-serif",
              }}>
                <div style={{ fontSize: 22, color: meta.color, marginTop: 2, flexShrink: 0 }}>{meta.icon}</div>
                <div style={{ flex: 1 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <span style={{ color: selected ? meta.color : C.white, fontSize: 14, fontWeight: 700 }}>{name}</span>
                    {selected && <Tag color={meta.color}>Selected</Tag>}
                  </div>
                  <div style={{ color: C.gray, fontSize: 12, marginTop: 3, lineHeight: 1.4 }}>{meta.desc}</div>
                </div>
              </button>
            );
          })}
          {form.selectedAssessments.length === 0 && (
            <button onClick={() => set("selectedAssessments", [])} style={{
              width: "100%", background: "none", border: `1px dashed ${C.border}`,
              borderRadius: 12, padding: 14, color: C.gray, fontSize: 13, cursor: "pointer",
              fontFamily: "'DM Sans', sans-serif",
            }}>Skip assessments — go straight to program</button>
          )}
        </div>
      )
    },
    // Dynamically generate assessment steps
    ...form.selectedAssessments.map(asmtName => ({
      title: asmtName,
      subtitle: ASSESSMENTS[asmtName]?.desc,
      isAssessment: true,
      asmtKey: asmtName,
    })),
    {
      title: "Choose Program", subtitle: "Starting template",
      content: (
        <div>
          <div style={{ background: `${C.blue}10`, border: `1px solid ${C.blue}33`, borderRadius: 12, padding: "12px 14px", marginBottom: 16 }}>
            <div style={{ color: "#7BADFF", fontSize: 12, lineHeight: 1.6 }}>
              ⚡ VOLT AI will customize this template using your client's assessment data and goal.
            </div>
          </div>
          {PROGRAM_TEMPLATES.map(p => (
            <button key={p.id} onClick={() => setPlanChoice(p.id)} style={{
              width: "100%", background: planChoice === p.id ? C.voltGlow2 : C.surface,
              border: `1px solid ${planChoice === p.id ? C.volt : C.border}`,
              borderRadius: 12, padding: "14px 16px", cursor: "pointer", marginBottom: 8,
              display: "flex", justifyContent: "space-between", alignItems: "center", fontFamily: "'DM Sans', sans-serif",
            }}>
              <div style={{ textAlign: "left" }}>
                <div style={{ color: planChoice === p.id ? C.volt : C.white, fontSize: 14, fontWeight: 700 }}>{p.name}</div>
                <div style={{ color: C.gray, fontSize: 12, marginTop: 2 }}>{p.days} · {p.level} · {p.focus}</div>
              </div>
              {planChoice === p.id && <span style={{ color: C.volt, fontSize: 18 }}>✓</span>}
            </button>
          ))}
        </div>
      )
    },
    {
      title: "AI Plan Generation", subtitle: "VOLT builds your client's program",
      content: (
        <div>
          {!aiPlan && !aiLoading && (
            <div>
              <Card style={{ marginBottom: 16 }}>
                <SectionLabel>Summary</SectionLabel>
                {[
                  ["Client", form.name || "—"],
                  ["Goal", form.goal || "—"],
                  ["Experience", form.experience || "—"],
                  ["Assessments", form.selectedAssessments.join(", ") || "None"],
                  ["Template", PROGRAM_TEMPLATES.find(p => p.id === planChoice)?.name || "—"],
                ].map(([l,v]) => <Row key={l} label={l} value={v} />)}
              </Card>
              <button onClick={generateAIPlan} style={{
                width: "100%", background: C.volt, border: "none", borderRadius: 12,
                padding: 16, fontFamily: "'Bebas Neue', sans-serif", fontSize: 18, letterSpacing: 2, color: "#000", cursor: "pointer",
              }}>⚡ GENERATE PERSONALIZED PLAN</button>
            </div>
          )}
          {aiLoading && (
            <div style={{ textAlign: "center", padding: "40px 0" }}>
              <div style={{ color: C.volt, fontFamily: "'Bebas Neue', sans-serif", fontSize: 22, letterSpacing: 2, marginBottom: 12 }}>GENERATING PLAN...</div>
              <div style={{ color: C.gray, fontSize: 13 }}>Analyzing assessment data & optimizing program</div>
              <div style={{ display: "flex", gap: 6, justifyContent: "center", marginTop: 20 }}>
                {[0,1,2,3,4].map(i => (
                  <div key={i} style={{ width: 8, height: 8, borderRadius: "50%", background: C.volt, animation: `pulse 1s ${i*0.15}s infinite` }} />
                ))}
              </div>
            </div>
          )}
          {aiPlan && !aiLoading && (
            <div>
              <div style={{ background: `${C.volt}08`, border: `1px solid ${C.volt}33`, borderRadius: 14, padding: 16, marginBottom: 14 }}>
                <div style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 10 }}>
                  <span style={{ fontSize: 16 }}>⚡</span>
                  <span style={{ color: C.volt, fontSize: 12, fontWeight: 700, letterSpacing: 0.5 }}>VOLT AI Generated Plan</span>
                </div>
                <div style={{ color: C.voltDim, fontSize: 12, lineHeight: 1.8, whiteSpace: "pre-wrap", maxHeight: 280, overflowY: "auto" }}>{aiPlan}</div>
              </div>
              <button onClick={generateAIPlan} style={{
                width: "100%", background: "none", border: `1px solid ${C.border}`,
                borderRadius: 10, padding: "10px 0", color: C.gray, fontSize: 13, cursor: "pointer",
                fontFamily: "'DM Sans', sans-serif", marginBottom: 8,
              }}>↺ Regenerate</button>
            </div>
          )}
        </div>
      )
    },
    {
      title: "Push to Client", subtitle: "Send plan & notify",
      content: (
        <div>
          {!pushed ? (
            <div>
              <Card style={{ marginBottom: 16 }}>
                <div style={{ display: "flex", gap: 12, alignItems: "center", marginBottom: 14 }}>
                  <Avatar name={form.name || "New"} size={48} color={C.volt} />
                  <div>
                    <div style={{ color: C.white, fontSize: 16, fontWeight: 700 }}>{form.name || "New Client"}</div>
                    <div style={{ color: C.gray, fontSize: 12 }}>{form.goal} · {form.experience}</div>
                  </div>
                </div>
                <Bar pct={1} color={C.volt} height={4} />
                <div style={{ display: "flex", gap: 8, marginTop: 12, flexWrap: "wrap" }}>
                  {form.selectedAssessments.map(a => <Tag key={a} color={ASSESSMENTS[a]?.color}>{a}</Tag>)}
                  {planChoice && <Tag color={C.blue}>{PROGRAM_TEMPLATES.find(p=>p.id===planChoice)?.name}</Tag>}
                </div>
              </Card>
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {[
                  ["Push Program to Client App", C.volt, "#000"],
                  ["Send Welcome + Overview Message", C.surface, C.white],
                ].map(([label, bg, color]) => (
                  <button key={label} onClick={() => setPushed(true)} style={{
                    background: bg, border: `1px solid ${bg === C.surface ? C.border : bg}`,
                    borderRadius: 12, padding: "14px 0", color, fontSize: 16,
                    fontFamily: "'Bebas Neue', sans-serif", letterSpacing: 1.5, cursor: "pointer",
                  }}>{label}</button>
                ))}
              </div>
            </div>
          ) : (
            <div style={{ textAlign: "center", padding: "30px 0" }}>
              <div style={{ fontSize: 48, marginBottom: 16 }}>✅</div>
              <div style={{ color: C.volt, fontFamily: "'Bebas Neue', sans-serif", fontSize: 26, letterSpacing: 2, marginBottom: 8 }}>PLAN PUSHED!</div>
              <div style={{ color: C.gray, fontSize: 13, lineHeight: 1.6 }}>
                {form.name}'s program is live in their app.<br />They'll be notified to start their first session.
              </div>
            </div>
          )}
        </div>
      )
    },
  ];

  // Resolve current step content (handle assessment steps)
  const currentStep = STEPS[step];
  let stepContent = currentStep?.content;
  if (currentStep?.isAssessment) {
    const aKey = currentStep.asmtKey;
    const aDef = ASSESSMENTS[aKey];
    const sections = aDef?.sections || [];
    const section = sections[activeSection] || sections[0];
    stepContent = (
      <div>
        {sections.length > 1 && (
          <div style={{ display: "flex", gap: 6, marginBottom: 16, overflowX: "auto" }}>
            {sections.map((s, i) => (
              <button key={i} onClick={() => setActiveSection(i)} style={{
                background: activeSection === i ? `${aDef.color}18` : C.surface,
                border: `1px solid ${activeSection === i ? aDef.color : C.border}`,
                color: activeSection === i ? aDef.color : C.gray,
                borderRadius: 20, padding: "5px 12px", fontSize: 11, fontWeight: 700,
                cursor: "pointer", whiteSpace: "nowrap", flexShrink: 0,
              }}>{s.name}</button>
            ))}
          </div>
        )}
        {section && (
          <div>
            <div style={{ color: aDef.color, fontSize: 12, fontWeight: 700, letterSpacing: 0.5, marginBottom: 14 }}>{section.name}</div>
            {section.fields.map(f => renderField(aKey, f))}
          </div>
        )}
      </div>
    );
  }

  return (
    <div style={{ padding: "0 0 30px" }}>
      <div style={{ padding: "16px 20px 18px", borderBottom: `1px solid ${C.border}`, position: "sticky", top: 56, background: C.bg, zIndex: 5 }}>
        <button onClick={onBack} style={{ background: "none", border: "none", color: C.volt, fontSize: 13, fontWeight: 700, cursor: "pointer", marginBottom: 10, fontFamily: "'DM Sans', sans-serif" }}>
          ← Cancel
        </button>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
          <div>
            <div style={{ color: C.gray, fontSize: 10, letterSpacing: 1.4, textTransform: "uppercase" }}>Step {step + 1} / {STEPS.length}</div>
            <div style={{ color: C.white, fontFamily: "'Bebas Neue', sans-serif", fontSize: 26, letterSpacing: 1, lineHeight: 1.1 }}>
              {currentStep?.title?.toUpperCase()}
            </div>
            <div style={{ color: C.gray, fontSize: 12, marginTop: 2 }}>{currentStep?.subtitle}</div>
          </div>
          {currentStep?.isAssessment && <Tag color={ASSESSMENTS[currentStep.asmtKey]?.color}>{ASSESSMENTS[currentStep.asmtKey]?.icon} {currentStep.asmtKey}</Tag>}
        </div>
        <div style={{ display: "flex", gap: 3, marginTop: 12 }}>
          {STEPS.map((_, i) => (
            <div key={i} style={{ flex: 1, height: 3, borderRadius: 2, background: i <= step ? C.volt : C.border, transition: "background 0.3s" }} />
          ))}
        </div>
      </div>

      <div style={{ padding: "20px 20px 0" }}>{stepContent}</div>

      <div style={{ padding: "20px 20px 0", display: "flex", gap: 10 }}>
        {step > 0 && (
          <button onClick={() => { setStep(s => s - 1); setActiveSection(0); }} style={{
            flex: 1, background: C.surface, border: `1px solid ${C.border}`,
            borderRadius: 12, padding: "14px 0", color: C.white,
            fontFamily: "'Bebas Neue', sans-serif", fontSize: 17, letterSpacing: 1, cursor: "pointer",
          }}>BACK</button>
        )}
        <button
          onClick={() => {
            if (step < STEPS.length - 1) {
              if (currentStep?.isAssessment && activeSection < (ASSESSMENTS[currentStep.asmtKey]?.sections?.length || 1) - 1) {
                setActiveSection(s => s + 1);
              } else {
                setStep(s => s + 1);
                setActiveSection(0);
              }
            } else { onBack(); }
          }}
          style={{
            flex: 2, background: step === STEPS.length - 1 && pushed ? C.green : C.volt,
            border: "none", borderRadius: 12, padding: "14px 0", color: "#000",
            fontFamily: "'Bebas Neue', sans-serif", fontSize: 17, letterSpacing: 1, cursor: "pointer",
          }}
        >
          {step === STEPS.length - 1 ? (pushed ? "DONE ✓" : "FINISH") : "CONTINUE →"}
        </button>
      </div>
    </div>
  );
};

// ── SCREEN: Plan Manager (Update / Modify Plans) ─────────────────
const PlanManagerScreen = ({ client, onBack }) => {
  const [tab, setTab] = useState("current");
  const [aiLoading, setAiLoading] = useState(false);
  const [aiSuggestions, setAiSuggestions] = useState("");
  const [pushed, setPushed] = useState(false);

  const progressData = [
    { lift: "Bench Press", current: "205 lbs", prev: "185 lbs", change: "+20", trend: "up", pct: 0.78 },
    { lift: "Squat",       current: "275 lbs", prev: "245 lbs", change: "+30", trend: "up", pct: 0.85 },
    { lift: "Deadlift",    current: "325 lbs", prev: "300 lbs", change: "+25", trend: "up", pct: 0.90 },
    { lift: "OHP",         current: "130 lbs", prev: "130 lbs", change: "0",   trend: "plateau", pct: 0.62 },
  ];

  const weeklySchedule = [
    { day: "Mon", session: "Push Day A", status: "active" },
    { day: "Tue", session: "Pull Day B", status: "active" },
    { day: "Wed", session: "Rest",       status: "rest" },
    { day: "Thu", session: "Leg Day A",  status: "active" },
    { day: "Fri", session: "Push Day B", status: "active" },
    { day: "Sat", session: "Pull Day A", status: "active" },
    { day: "Sun", session: "Rest",       status: "rest" },
  ];

  const getAISuggestions = async () => {
    setAiLoading(true);
    const txt = await callAI(
      "You are VOLT AI, an elite strength coach. Analyze training progress data and suggest specific program modifications. Be precise — cite the data, explain the why, give the exact change.",
      `Analyze this client's progress and suggest program modifications:

Client: ${client.name}
Goal: ${client.goal}
Current Plan: ${client.currentPlan?.name} — Week ${client.currentPlan?.week}/${client.currentPlan?.totalWeeks}
Adherence: ${client.adherence}%

Progress Data:
${progressData.map(p => `${p.lift}: ${p.prev} → ${p.current} (${p.change}) — ${p.trend}`).join("\n")}

Current Schedule:
${weeklySchedule.map(w => `${w.day}: ${w.session}`).join("\n")}

Provide:
1. What's working — reinforce
2. What's stalling — specific fix
3. Volume/intensity adjustments
4. Any exercise swaps recommended
5. Recovery / deload timing
Be direct and specific. No generic advice.`
    ).catch(() => "Unable to generate suggestions.");
    setAiSuggestions(txt);
    setAiLoading(false);
  };

  return (
    <div style={{ padding: "0 0 30px" }}>
      <div style={{ padding: "14px 20px 16px", borderBottom: `1px solid ${C.border}` }}>
        <button onClick={onBack} style={{ background: "none", border: "none", color: C.volt, fontSize: 13, fontWeight: 700, cursor: "pointer", marginBottom: 10, fontFamily: "'DM Sans', sans-serif" }}>← Back</button>
        <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
          <Avatar name={client.name} size={44} color={client.accentColor} />
          <div>
            <div style={{ color: C.white, fontFamily: "'Bebas Neue', sans-serif", fontSize: 22, letterSpacing: 0.5 }}>{client.name}</div>
            <div style={{ color: C.gray, fontSize: 12 }}>Plan Manager · Week {client.currentPlan?.week || 1}</div>
          </div>
        </div>
      </div>

      <div style={{ padding: "12px 20px", display: "flex", gap: 6 }}>
        {["current","progress","modify","push"].map(t => (
          <button key={t} onClick={() => setTab(t)} style={{
            background: tab === t ? C.volt : C.surface, border: `1px solid ${tab === t ? C.volt : C.border}`,
            color: tab === t ? "#000" : C.gray, borderRadius: 8, padding: "6px 12px",
            fontSize: 11, fontWeight: 700, cursor: "pointer", textTransform: "capitalize", flexShrink: 0,
          }}>{t === "push" ? "Push Plan" : t === "modify" ? "AI Modify" : t.charAt(0).toUpperCase() + t.slice(1)}</button>
        ))}
      </div>

      <div style={{ padding: "0 20px" }}>
        {tab === "current" && (
          <div>
            <div style={{ background: `linear-gradient(135deg, #0c1500, #0f1c00)`, border: `1px solid ${C.volt}33`, borderRadius: 14, padding: 16, marginBottom: 16 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 10 }}>
                <div>
                  <Tag color={C.volt}>ACTIVE PROGRAM</Tag>
                  <div style={{ color: C.white, fontFamily: "'Bebas Neue', sans-serif", fontSize: 22, letterSpacing: 0.5, marginTop: 6 }}>{client.currentPlan?.name || "PPL Program"}</div>
                  <div style={{ color: C.gray, fontSize: 12 }}>Week {client.currentPlan?.week} of {client.currentPlan?.totalWeeks}</div>
                </div>
                <ScoreRing score={client.currentPlan?.week || 6} max={client.currentPlan?.totalWeeks || 12} size={56} color={C.volt} />
              </div>
              <Bar pct={(client.currentPlan?.week || 6) / (client.currentPlan?.totalWeeks || 12)} height={5} />
            </div>
            <SectionLabel>Weekly Schedule</SectionLabel>
            {weeklySchedule.map((w, i) => (
              <div key={i} style={{
                background: C.surface, border: `1px solid ${w.status === "rest" ? C.border : C.borderLight}`,
                borderRadius: 10, padding: "12px 14px", marginBottom: 6,
                display: "flex", justifyContent: "space-between", alignItems: "center",
                opacity: w.status === "rest" ? 0.5 : 1,
              }}>
                <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
                  <span style={{ color: C.gray, fontFamily: "'Bebas Neue', sans-serif", fontSize: 14, width: 28 }}>{w.day}</span>
                  <span style={{ color: w.status === "rest" ? C.gray : C.white, fontSize: 13, fontWeight: 600 }}>{w.session}</span>
                </div>
                {w.status !== "rest" && <span style={{ color: C.volt, fontSize: 12 }}>View →</span>}
              </div>
            ))}
          </div>
        )}

        {tab === "progress" && (
          <div>
            <SectionLabel>Lift Progression — Last 6 Weeks</SectionLabel>
            {progressData.map((l, i) => (
              <Card key={i} style={{ marginBottom: 10 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
                  <div style={{ color: C.white, fontSize: 14, fontWeight: 700 }}>{l.lift}</div>
                  <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                    <span style={{ color: l.trend === "plateau" ? C.orange : C.green, fontSize: 12, fontWeight: 700 }}>
                      {l.trend === "plateau" ? "⚠ Plateau" : `▲ ${l.change}`}
                    </span>
                    <span style={{ color: C.white, fontFamily: "'Bebas Neue', sans-serif", fontSize: 20 }}>{l.current}</span>
                  </div>
                </div>
                <Bar pct={l.pct} color={l.trend === "plateau" ? C.orange : C.volt} height={5} />
                <div style={{ color: C.gray, fontSize: 11, marginTop: 4 }}>Previous: {l.prev}</div>
              </Card>
            ))}
          </div>
        )}

        {tab === "modify" && (
          <div>
            {!aiSuggestions && !aiLoading && (
              <div>
                <div style={{ background: `${C.blue}10`, border: `1px solid ${C.blue}33`, borderRadius: 12, padding: "14px", marginBottom: 16 }}>
                  <div style={{ color: "#7BADFF", fontSize: 13, lineHeight: 1.6 }}>
                    ⚡ VOLT AI will analyze {client.name}'s progress data, plateaus, and adherence to recommend precise program modifications. Changes can be pushed directly to their app.
                  </div>
                </div>
                <button onClick={getAISuggestions} style={{
                  width: "100%", background: C.volt, border: "none", borderRadius: 12,
                  padding: 16, fontFamily: "'Bebas Neue', sans-serif", fontSize: 18, letterSpacing: 2, color: "#000", cursor: "pointer",
                }}>⚡ ANALYZE & SUGGEST CHANGES</button>
              </div>
            )}
            {aiLoading && (
              <div style={{ textAlign: "center", padding: "40px 0" }}>
                <div style={{ color: C.volt, fontFamily: "'Bebas Neue', sans-serif", fontSize: 20, letterSpacing: 2, marginBottom: 10 }}>ANALYZING DATA...</div>
                <div style={{ color: C.gray, fontSize: 12 }}>Cross-referencing progress, plateaus & recovery</div>
                <div style={{ display: "flex", gap: 6, justifyContent: "center", marginTop: 16 }}>
                  {[0,1,2,3,4].map(i => <div key={i} style={{ width: 8, height: 8, borderRadius: "50%", background: C.volt, animation: `pulse 1s ${i*0.15}s infinite` }} />)}
                </div>
              </div>
            )}
            {aiSuggestions && !aiLoading && (
              <div>
                <div style={{ background: `${C.volt}06`, border: `1px solid ${C.volt}33`, borderRadius: 14, padding: 16, marginBottom: 14 }}>
                  <div style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 12 }}>
                    <span style={{ fontSize: 16 }}>⚡</span>
                    <span style={{ color: C.volt, fontSize: 12, fontWeight: 700, letterSpacing: 0.5 }}>VOLT AI Recommendations</span>
                  </div>
                  <div style={{ color: C.voltDim, fontSize: 12, lineHeight: 1.8, whiteSpace: "pre-wrap", maxHeight: 300, overflowY: "auto" }}>{aiSuggestions}</div>
                </div>
                <div style={{ display: "flex", gap: 8 }}>
                  <button onClick={getAISuggestions} style={{
                    flex: 1, background: "none", border: `1px solid ${C.border}`,
                    borderRadius: 10, padding: "12px 0", color: C.gray, fontSize: 13, cursor: "pointer", fontFamily: "'DM Sans', sans-serif",
                  }}>↺ Regenerate</button>
                  <button onClick={() => setTab("push")} style={{
                    flex: 2, background: C.volt, border: "none",
                    borderRadius: 10, padding: "12px 0", color: "#000",
                    fontFamily: "'Bebas Neue', sans-serif", fontSize: 16, letterSpacing: 1, cursor: "pointer",
                  }}>APPLY & PUSH →</button>
                </div>
              </div>
            )}
          </div>
        )}

        {tab === "push" && (
          <div>
            {!pushed ? (
              <div>
                <div style={{ background: C.voltGlow2, border: `1px solid ${C.volt}22`, borderRadius: 14, padding: 16, marginBottom: 16 }}>
                  <div style={{ color: C.voltDim, fontSize: 13, lineHeight: 1.6 }}>
                    Push updated plan to {client.name}'s app. They'll receive a notification and see changes at the start of their next session.
                  </div>
                </div>
                <SectionLabel>Select what to push</SectionLabel>
                {[
                  { label: "Updated Weekly Schedule", sub: "Modified days & sessions" },
                  { label: "Exercise Modifications",  sub: "Swaps based on plateau data" },
                  { label: "New Volume Targets",       sub: "Adjusted sets/reps/weight" },
                  { label: "Deload Week Trigger",      sub: "Inserts recovery week next" },
                ].map((item, i) => (
                  <div key={i} style={{ background: C.surface, border: `1px solid ${C.border}`, borderRadius: 10, padding: "12px 14px", marginBottom: 8, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <div>
                      <div style={{ color: C.white, fontSize: 13, fontWeight: 700 }}>{item.label}</div>
                      <div style={{ color: C.gray, fontSize: 11 }}>{item.sub}</div>
                    </div>
                    <div style={{ width: 20, height: 20, borderRadius: "50%", background: `${C.volt}22`, border: `2px solid ${C.volt}`, display: "flex", alignItems: "center", justifyContent: "center" }}>
                      <div style={{ width: 8, height: 8, borderRadius: "50%", background: C.volt }} />
                    </div>
                  </div>
                ))}
                <button onClick={() => setPushed(true)} style={{
                  width: "100%", background: C.volt, border: "none", borderRadius: 12,
                  padding: "16px 0", marginTop: 12,
                  fontFamily: "'Bebas Neue', sans-serif", fontSize: 18, letterSpacing: 2, color: "#000", cursor: "pointer",
                }}>PUSH UPDATES TO CLIENT ▶</button>
              </div>
            ) : (
              <div style={{ textAlign: "center", padding: "40px 0" }}>
                <div style={{ fontSize: 52, marginBottom: 12 }}>✅</div>
                <div style={{ color: C.volt, fontFamily: "'Bebas Neue', sans-serif", fontSize: 26, letterSpacing: 2, marginBottom: 8 }}>PLAN UPDATED!</div>
                <div style={{ color: C.gray, fontSize: 13, lineHeight: 1.7 }}>
                  {client.name} has been notified.<br />Changes go live at their next session.
                </div>
                <button onClick={onBack} style={{
                  marginTop: 24, background: "none", border: `1px solid ${C.border}`,
                  borderRadius: 10, padding: "10px 24px", color: C.gray, fontSize: 13,
                  cursor: "pointer", fontFamily: "'DM Sans', sans-serif",
                }}>← Back to Roster</button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

// ── App Shell ────────────────────────────────────────────────────
export default function App() {
  const [screen, setScreen] = useState("roster");
  const [selectedClient, setSelectedClient] = useState(null);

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
        @keyframes fadeIn { from{opacity:0;transform:translateY(6px)} to{opacity:1;transform:translateY(0)} }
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
            <span style={{ color: C.gray, fontSize: 11, fontFamily: "'DM Sans', sans-serif", letterSpacing: 0, marginLeft: 8, fontWeight: 700 }}>TRAINER</span>
          </div>
          <div style={{ display: "flex", gap: 5, alignItems: "center", background: C.voltGlow, border: `1px solid ${C.volt}33`, borderRadius: 20, padding: "3px 10px" }}>
            <div style={{ width: 6, height: 6, borderRadius: "50%", background: C.volt }} />
            <span style={{ color: C.volt, fontSize: 11, fontWeight: 700, letterSpacing: 0.5 }}>AI ACTIVE</span>
          </div>
        </div>

        <div style={{ overflowY: "auto" }}>
          {screen === "roster" && (
            <RosterScreen
              onSelect={c => { setSelectedClient(c); setScreen("plans"); }}
              onAdd={() => setScreen("add")}
            />
          )}
          {screen === "add" && <AddClientScreen onBack={() => setScreen("roster")} />}
          {screen === "plans" && selectedClient && (
            <PlanManagerScreen client={selectedClient} onBack={() => setScreen("roster")} />
          )}
        </div>
      </div>
    </>
  );
}
