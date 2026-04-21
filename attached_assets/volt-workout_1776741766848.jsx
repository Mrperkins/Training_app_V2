import { useState, useEffect, useRef } from "react";

const T = {
  bg:"#06060A", surface:"#0C0C12", surfaceB:"#111118", surfaceC:"#16161E",
  border:"#1C1C26", borderB:"#252530",
  volt:"#C8FF00", voltDim:"#5C7500", voltGlow:"rgba(200,255,0,0.07)",
  white:"#EEEEF3", offwhite:"#B8B8C4", gray:"#68687A", grayDim:"#363645",
  red:"#FF3D3D",   redSoft:"rgba(255,61,61,0.08)",
  amber:"#F5A623", amberSoft:"rgba(245,166,35,0.08)",
  blue:"#3A8EFF",  blueSoft:"rgba(58,142,255,0.08)",
  green:"#00CC7A", greenSoft:"rgba(0,204,122,0.08)",
  purple:"#9966FF",purpleSoft:"rgba(153,102,255,0.08)",
  rose:"#FF5580",
  xs:10, sm:12, base:14, md:16, lg:20, xl:24, xxl:32, disp:42, hero:56,
  s2:2,s4:4,s6:6,s8:8,s10:10,s12:12,s14:14,s16:16,s20:20,s24:24,s28:28,s32:32,s40:40,
  r4:4,r6:6,r8:8,r10:10,r12:12,r14:14,r16:16,r20:20,r24:24,r32:32,
};

// ── Icons ─────────────────────────────────────────────────────────
const PATHS = {
  bolt:    "M13 2L4.5 13H11L9 22L19.5 9H13L13 2Z",
  check:   "M20 6L9 17l-5-5",
  close:   "M18 6L6 18M6 6l12 12",
  arrowR:  "M5 12h14M12 5l7 7-7 7",
  arrowL:  "M19 12H5M12 19l-7-7 7-7",
  send:    "M22 2L11 13M22 2L15 22l-4-9-9-4 20-7z",
  mic:     "M12 1a3 3 0 00-3 3v8a3 3 0 006 0V4a3 3 0 00-3-3zM19 10v2a7 7 0 01-14 0v-2M12 19v4M8 23h8",
  swap:    "M17 1l4 4-4 4M3 11V9a4 4 0 014-4h14M7 23l-4-4 4-4M21 13v2a4 4 0 01-4 4H3",
  cpu:     "M9 1v3M15 1v3M9 20v3M15 20v3M1 9h3M1 15h3M20 9h3M20 15h3M4 4h16a2 2 0 012 2v12a2 2 0 01-2 2H4a2 2 0 01-2-2V6a2 2 0 012-2zM9 9h6v6H9z",
  timer:   "M12 2a10 10 0 100 20A10 10 0 0012 2zM12 6v6l4 2",
  trophy:  "M6 9H4.5a2.5 2.5 0 010-5H6M18 9h1.5a2.5 2.5 0 000-5H18M4 22h16M12 17v5M6 4h12v9a6 6 0 01-12 0z",
  fire:    "M12 2c0 0-5 5.5-5 10a5 5 0 0010 0C17 7.5 12 2 12 2z",
  star:    "M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z",
  chevD:   "M6 9l6 6 6-6",
  chevU:   "M18 15l-6-6-6 6",
  plus:    "M12 5v14M5 12h14",
  refresh: "M23 4v6h-6M1 20v-6h6M3.5 9a9 9 0 0114.8-3.4L23 10M1 14l4.7 4.4A9 9 0 0020.5 15",
  activity:"M22 12h-4l-3 9L9 3l-3 9H2",
  share:   "M4 12v8a2 2 0 002 2h12a2 2 0 002-2v-8M16 6l-4-4-4 4M12 2v13",
  heart:   "M20.84 4.61a5.5 5.5 0 00-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 00-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 000-7.78z",
};

const Icon = ({name,size=16,color=T.gray,style={}}) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color}
    strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round"
    style={{display:"block",flexShrink:0,...style}}>
    <path d={PATHS[name]||""}/>
  </svg>
);

// ── Primitives ─────────────────────────────────────────────────────
const Badge = ({children,color=T.volt}) => (
  <span style={{background:`${color}18`,border:`1px solid ${color}38`,color,
    fontSize:T.xs,fontWeight:700,letterSpacing:1.3,textTransform:"uppercase",
    padding:"2px 7px",borderRadius:T.r4,fontFamily:"'Bebas Neue',sans-serif",
    whiteSpace:"nowrap",display:"inline-block"}}>{children}</span>
);

const Bar = ({value,color=T.volt,height=3}) => (
  <div style={{background:T.surfaceC,borderRadius:height,height,overflow:"hidden"}}>
    <div style={{height:"100%",borderRadius:height,width:`${Math.min(100,Math.max(0,value))}%`,
      background:`linear-gradient(90deg,${color}70,${color})`,
      transition:"width 0.5s cubic-bezier(.4,0,.2,1)"}}/>
  </div>
);

const Btn = ({children,variant="primary",color,onClick,full,size="md",disabled,style:sx={}}) => {
  const ac=color||T.volt;
  const szStyle=size==="sm"
    ?{padding:`${T.s6}px ${T.s12}px`,fontSize:T.xs,letterSpacing:0.5,fontFamily:"'DM Sans',sans-serif"}
    :size==="lg"
    ?{padding:`${T.s16}px ${T.s24}px`,fontSize:T.md,letterSpacing:1.5,fontFamily:"'Bebas Neue',sans-serif"}
    :{padding:`${T.s12}px ${T.s20}px`,fontSize:T.sm,letterSpacing:1.2,fontFamily:"'Bebas Neue',sans-serif"};
  const vStyle=variant==="primary"
    ?{background:ac,border:"none",color:"#000"}
    :variant==="outline"
    ?{background:"none",border:`1px solid ${T.border}`,color:T.offwhite}
    :{background:`${ac}14`,border:`1px solid ${ac}28`,color:ac};
  return (
    <button onClick={onClick} disabled={disabled} style={{
      ...szStyle,...vStyle,width:full?"100%":"auto",borderRadius:T.r10,
      cursor:disabled?"not-allowed":"pointer",opacity:disabled?0.4:1,
      display:"flex",alignItems:"center",justifyContent:"center",
      gap:T.s8,fontWeight:700,textTransform:"uppercase",transition:"opacity 0.15s",...sx}}>
      {children}
    </button>
  );
};

const Dots = ({color=T.volt}) => (
  <div style={{display:"flex",gap:T.s6,alignItems:"center"}}>
    {[0,1,2].map(i=>(
      <div key={i} style={{width:5,height:5,borderRadius:"50%",background:color,
        animation:`dot 1.2s ${i*0.18}s infinite`}}/>
    ))}
  </div>
);

// ── AI ────────────────────────────────────────────────────────────
const callAI = async (system, prompt) => {
  const r = await fetch("https://api.anthropic.com/v1/messages", {
    method:"POST", headers:{"Content-Type":"application/json"},
    body: JSON.stringify({
      model:"claude-sonnet-4-20250514", max_tokens:1000,
      system, messages:[{role:"user",content:prompt}]
    })
  });
  const d = await r.json();
  return d.content?.[0]?.text || "";
};

// ── Exercise Data ─────────────────────────────────────────────────
const EXERCISES = [
  {name:"Barbell Bench Press",  muscle:"Chest",      target:"3×8 @ 185 lbs", last:"175 lbs × 8",  tip:"Shoulder blades retracted. Drive feet into the floor."},
  {name:"Incline DB Press",     muscle:"Upper Chest", target:"3×10 @ 65 lbs", last:"60 lbs × 10",  tip:"15–30° incline. Control the eccentric — 2 seconds down."},
  {name:"Cable Fly",            muscle:"Chest",       target:"3×12 @ 30 lbs", last:"30 lbs × 12",  tip:"Keep a slight elbow bend. Squeeze hard at the peak."},
  {name:"Overhead Press",       muscle:"Shoulders",   target:"3×8 @ 120 lbs", last:"115 lbs × 6",  tip:"Go for 8 reps today — you stalled at 6 twice."},
  {name:"Lateral Raise",        muscle:"Shoulders",   target:"3×15 @ 20 lbs", last:"20 lbs × 12",  tip:"Lead with elbows. No swinging."},
  {name:"Tricep Pushdown",      muscle:"Triceps",     target:"3×12 @ 50 lbs", last:"50 lbs × 10",  tip:"Lock elbows at your sides. Full extension at the bottom."},
];

const QUICK_PROMPTS = [
  "Is this weight right for me?",
  "Swap this exercise",
  "What muscle does this work?",
  "How's my progress on this lift?",
  "What should I focus on next set?",
];

// ═══════════════════════════════════════════════════════════════
// CHAT BAR COMPONENT
// ═══════════════════════════════════════════════════════════════
const ChatBar = ({exercise, sessionContext, expanded, onToggle}) => {
  const [input, setInput] = useState("");
  const [messages, setMessages] = useState([
    {role:"ai", text:"Push Day A loaded. Ask me anything mid-workout — swaps, form cues, pacing. I have your full session context."}
  ]);
  const [loading, setLoading] = useState(false);
  const [voiceActive, setVoiceActive] = useState(false);
  const bottomRef = useRef(null);
  const inputRef = useRef(null);

  useEffect(()=>{
    if(expanded && bottomRef.current){
      bottomRef.current.scrollIntoView({behavior:"smooth"});
    }
  },[messages, expanded]);

  const send = async (text) => {
    const q = text || input.trim();
    if(!q) return;
    setInput("");
    setMessages(p=>[...p,{role:"user",text:q}]);
    setLoading(true);
    const reply = await callAI(
      `You are VOLT AI, an elite personal trainer assistant embedded in a live workout session. You are direct, precise, and energizing — like a knowledgeable coach standing next to the athlete. Keep responses under 3 sentences. Use the session context provided.`,
      `Session context: Push Day A, exercise ${sessionContext.exerciseIndex+1}/6: ${exercise.name}, target ${exercise.target}, last session: ${exercise.last}. Sets completed: ${sessionContext.setsCompleted}. Elapsed: ${sessionContext.elapsed}.\n\nAthlete question: ${q}`
    ).catch(()=>"Focus on the movement — we can troubleshoot after the set.");
    setMessages(p=>[...p,{role:"ai",text:reply}]);
    setLoading(false);
  };

  return (
    <div style={{
      position:"fixed", bottom:0, left:"50%", transform:"translateX(-50%)",
      width:"100%", maxWidth:430, zIndex:300,
      background:`${T.bg}f8`, backdropFilter:"blur(24px)",
      borderTop:`1px solid ${T.border}`,
      transition:"all 0.3s cubic-bezier(.4,0,.2,1)",
    }}>
      {/* Collapsed tab */}
      {!expanded && (
        <button onClick={onToggle} style={{
          width:"100%", background:"none", border:"none",
          padding:`${T.s10}px ${T.s20}px`, cursor:"pointer",
          display:"flex", alignItems:"center", gap:T.s10,
        }}>
          <div style={{
            width:32,height:32,borderRadius:"50%",
            background:`${T.volt}18`,border:`1px solid ${T.volt}30`,
            display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0,
          }}>
            <Icon name="cpu" size={14} color={T.volt}/>
          </div>
          <div style={{flex:1,textAlign:"left"}}>
            <div style={{color:T.offwhite,fontSize:T.sm,fontWeight:600}}>Ask VOLT anything</div>
            <div style={{color:T.gray,fontSize:T.xs,marginTop:2}}>Swaps · form cues · pacing · questions</div>
          </div>
          <Icon name="chevU" size={16} color={T.gray}/>
        </button>
      )}

      {/* Expanded panel */}
      {expanded && (
        <div style={{display:"flex",flexDirection:"column",height:380}}>
          {/* Header */}
          <div style={{
            display:"flex",alignItems:"center",gap:T.s10,
            padding:`${T.s10}px ${T.s16}px`,borderBottom:`1px solid ${T.border}`,flexShrink:0,
          }}>
            <div style={{width:28,height:28,borderRadius:"50%",background:`${T.volt}18`,border:`1px solid ${T.volt}30`,display:"flex",alignItems:"center",justifyContent:"center"}}>
              <Icon name="cpu" size={13} color={T.volt}/>
            </div>
            <div style={{flex:1}}>
              <div style={{color:T.volt,fontSize:T.sm,fontWeight:700}}>VOLT AI Coach</div>
              <div style={{color:T.gray,fontSize:T.xs}}>{exercise.name} · Set {sessionContext.setsCompleted+1}</div>
            </div>
            <button onClick={onToggle} style={{background:"none",border:"none",cursor:"pointer",padding:T.s4}}>
              <Icon name="chevD" size={16} color={T.gray}/>
            </button>
          </div>

          {/* Messages */}
          <div style={{flex:1,overflowY:"auto",padding:`${T.s12}px ${T.s16}px`,display:"flex",flexDirection:"column",gap:T.s10}}>
            {messages.map((m,i)=>(
              <div key={i} style={{display:"flex",justifyContent:m.role==="user"?"flex-end":"flex-start",gap:T.s8}}>
                {m.role==="ai"&&(
                  <div style={{width:24,height:24,borderRadius:"50%",background:`${T.volt}18`,border:`1px solid ${T.volt}30`,display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0,alignSelf:"flex-end"}}>
                    <Icon name="bolt" size={11} color={T.volt}/>
                  </div>
                )}
                <div style={{
                  maxWidth:"78%",padding:`${T.s8}px ${T.s12}px`,
                  borderRadius:m.role==="user"?"14px 14px 4px 14px":"14px 14px 14px 4px",
                  background:m.role==="user"?T.volt:T.surfaceB,
                  border:m.role==="user"?"none":`1px solid ${T.border}`,
                  color:m.role==="user"?"#000":T.offwhite,
                  fontSize:T.sm,lineHeight:1.55,
                }}>{m.text}</div>
              </div>
            ))}
            {loading&&(
              <div style={{display:"flex",gap:T.s8,alignItems:"center"}}>
                <div style={{width:24,height:24,borderRadius:"50%",background:`${T.volt}18`,border:`1px solid ${T.volt}30`,display:"flex",alignItems:"center",justifyContent:"center"}}>
                  <Icon name="bolt" size={11} color={T.volt}/>
                </div>
                <div style={{background:T.surfaceB,border:`1px solid ${T.border}`,borderRadius:"14px 14px 14px 4px",padding:`${T.s8}px ${T.s12}px`}}>
                  <Dots/>
                </div>
              </div>
            )}
            <div ref={bottomRef}/>
          </div>

          {/* Quick prompts */}
          <div style={{padding:`${T.s6}px ${T.s16}px`,overflowX:"auto",display:"flex",gap:T.s6,flexShrink:0,borderTop:`1px solid ${T.border}`}}>
            {QUICK_PROMPTS.map(q=>(
              <button key={q} onClick={()=>send(q)} style={{
                background:T.surfaceC,border:`1px solid ${T.border}`,
                borderRadius:T.r20,padding:`${T.s5}px ${T.s12}px`,
                color:T.gray,fontSize:T.xs,cursor:"pointer",whiteSpace:"nowrap",flexShrink:0,
                fontFamily:"'DM Sans',sans-serif",
              }}>{q}</button>
            ))}
          </div>

          {/* Input row */}
          <div style={{padding:`${T.s8}px ${T.s12}px ${T.s16}px`,display:"flex",gap:T.s8,flexShrink:0}}>
            <button onClick={()=>setVoiceActive(v=>!v)} style={{
              width:40,height:40,borderRadius:"50%",flexShrink:0,
              background:voiceActive?T.red:`${T.purple}18`,
              border:`1px solid ${voiceActive?T.red:T.purple+"38"}`,
              display:"flex",alignItems:"center",justifyContent:"center",cursor:"pointer",
              animation:voiceActive?"pulse 1.5s infinite":"none",
            }}>
              <Icon name="mic" size={16} color={voiceActive?"#fff":T.purple}/>
            </button>
            <input
              ref={inputRef}
              value={input}
              onChange={e=>setInput(e.target.value)}
              onKeyDown={e=>e.key==="Enter"&&send()}
              placeholder={voiceActive?"Listening...":"Ask anything mid-set..."}
              style={{
                flex:1,background:T.surfaceB,border:`1px solid ${T.border}`,
                borderRadius:T.r10,padding:`${T.s10}px ${T.s14}px`,
                color:T.white,fontSize:T.sm,outline:"none",
              }}
            />
            <button onClick={()=>send()} style={{
              width:40,height:40,borderRadius:T.r10,flexShrink:0,
              background:input.trim()?T.volt:T.surfaceC,
              border:`1px solid ${input.trim()?T.volt:T.border}`,
              display:"flex",alignItems:"center",justifyContent:"center",cursor:"pointer",
              transition:"all 0.15s",
            }}>
              <Icon name="send" size={14} color={input.trim()?"#000":T.gray}/>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

// ═══════════════════════════════════════════════════════════════
// POST-WORKOUT RATING
// ═══════════════════════════════════════════════════════════════
const PostWorkoutRating = ({sessionStats, onDone}) => {
  const [phase, setPhase] = useState("rating"); // rating → detail → insights → done
  const [selected, setSelected] = useState(null);
  const [freeText, setFreeText] = useState("");
  const [insights, setInsights] = useState("");
  const [loading, setLoading] = useState(false);

  const RATINGS = [
    {
      id:"great",
      label:"Felt great",
      sub:"Strong, energized, hit all targets",
      color:T.green,
      icon:"fire",
      emoji:"💪",
    },
    {
      id:"good",
      label:"Solid session",
      sub:"Mostly on track, minor adjustments",
      color:T.volt,
      icon:"check",
      emoji:"",
    },
    {
      id:"okay",
      label:"Got through it",
      sub:"Low energy but completed the work",
      color:T.amber,
      icon:"activity",
      emoji:"",
    },
    {
      id:"tough",
      label:"Workout was tough",
      sub:"Struggled — weights felt heavy",
      color:T.rose,
      icon:"heart",
      emoji:"",
    },
    {
      id:"poor",
      label:"Not my best",
      sub:"Off day — body wasn't cooperating",
      color:T.red,
      icon:"refresh",
      emoji:"",
    },
  ];

  const DETAIL_OPTIONS = {
    great:  ["Hit a PR","Weights felt light","Great pump","High energy all session","Recovery was strong"],
    good:   ["Mostly on target","One or two tough sets","Form felt solid","Slightly tired but pushed through"],
    okay:   ["Low sleep affected me","Was distracted","Nutrition was off today","Fatigue from previous session"],
    tough:  ["Weights felt heavier than normal","Joints felt stiff","Didn't hit all reps","Cardiovascular was tough"],
    poor:   ["Very low energy","Pain or discomfort","Skipped some sets","Was not mentally there today"],
  };

  const [detailTags, setDetailTags] = useState([]);

  const toggleTag = (t) => setDetailTags(p=>p.includes(t)?p.filter(x=>x!==t):[...p,t]);

  const generateInsights = async () => {
    setLoading(true);
    setPhase("insights");
    const r = RATINGS.find(r=>r.id===selected);
    const txt = await callAI(
      `You are VOLT AI post-workout analysis. Given a workout rating and details, generate 2–3 specific, actionable insights. Address: what this data means for next session, any recovery adjustments, and one encouraging observation. Be direct and precise — no generic motivational filler. Format as short labeled paragraphs.`,
      `Workout: Push Day A. Rating: "${r?.label}". Details: ${detailTags.join(", ")||"none"}. Free notes: "${freeText||"none"}". Session stats: ${sessionStats.setsCompleted} sets completed, ${sessionStats.elapsed} elapsed, ${sessionStats.volumeTotal} lbs total volume. Pathway: Hypertrophy.`
    ).catch(()=>"Session logged. Rest up and come back strong.");
    setInsights(txt);
    setLoading(false);
  };

  const selected_r = RATINGS.find(r=>r.id===selected);

  // ── Phase: Rating ─────────────────────────────────────────────
  if(phase==="rating") return (
    <div style={{position:"fixed",inset:0,background:T.bg,zIndex:500,overflowY:"auto",padding:`${T.s24}px ${T.s20}px ${T.s40}px`}}>

      {/* Session complete header */}
      <div style={{textAlign:"center",marginBottom:T.s32}}>
        <div style={{
          width:64,height:64,borderRadius:"50%",
          background:`${T.volt}18`,border:`2px solid ${T.volt}40`,
          display:"flex",alignItems:"center",justifyContent:"center",
          margin:`0 auto ${T.s16}px`,
        }}>
          <Icon name="trophy" size={28} color={T.volt}/>
        </div>
        <div style={{color:T.volt,fontFamily:"'Bebas Neue',sans-serif",fontSize:T.disp,letterSpacing:2,lineHeight:1}}>SESSION<br/>COMPLETE</div>
        <div style={{color:T.gray,fontSize:T.sm,marginTop:T.s10}}>Push Day A · {sessionStats.elapsed}</div>
      </div>

      {/* Quick stats strip */}
      <div style={{display:"flex",gap:T.s8,marginBottom:T.s32}}>
        {[
          {label:"Volume",    value:sessionStats.volumeTotal, unit:"lbs"},
          {label:"Sets Done", value:sessionStats.setsCompleted, unit:"sets"},
          {label:"PRs",       value:sessionStats.prs,          unit:"today"},
        ].map(s=>(
          <div key={s.label} style={{flex:1,background:T.surface,border:`1px solid ${T.border}`,borderRadius:T.r12,padding:T.s12,textAlign:"center"}}>
            <div style={{color:T.gray,fontSize:T.xs,letterSpacing:1.2,textTransform:"uppercase",marginBottom:T.s4}}>{s.label}</div>
            <div style={{color:T.volt,fontFamily:"'Bebas Neue',sans-serif",fontSize:T.xl,lineHeight:1}}>{s.value}</div>
            <div style={{color:T.gray,fontSize:T.xs,marginTop:T.s2}}>{s.unit}</div>
          </div>
        ))}
      </div>

      {/* Rating question */}
      <div style={{marginBottom:T.s24}}>
        <div style={{color:T.white,fontFamily:"'Bebas Neue',sans-serif",fontSize:T.xxl,letterSpacing:0.5,marginBottom:T.s6}}>How was that session?</div>
        <div style={{color:T.gray,fontSize:T.sm}}>Your honest feedback trains VOLT to optimize your next workout.</div>
      </div>

      {/* Rating cards */}
      <div style={{display:"flex",flexDirection:"column",gap:T.s8,marginBottom:T.s24}}>
        {RATINGS.map(r=>(
          <button key={r.id} onClick={()=>setSelected(r.id)} style={{
            background:selected===r.id?`${r.color}12`:T.surface,
            border:`1.5px solid ${selected===r.id?r.color:T.border}`,
            borderLeft:`4px solid ${r.color}`,
            borderRadius:T.r12,padding:`${T.s14}px ${T.s16}px`,
            cursor:"pointer",display:"flex",gap:T.s14,alignItems:"center",
            transition:"all 0.15s",textAlign:"left",
          }}>
            <div style={{
              width:40,height:40,borderRadius:"50%",
              background:`${r.color}18`,border:`1.5px solid ${r.color}38`,
              display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0,
            }}>
              <Icon name={r.icon} size={18} color={r.color}/>
            </div>
            <div style={{flex:1}}>
              <div style={{color:selected===r.id?r.color:T.white,fontSize:T.base,fontWeight:700}}>{r.label}</div>
              <div style={{color:T.gray,fontSize:T.sm,marginTop:T.s2}}>{r.sub}</div>
            </div>
            {selected===r.id&&(
              <div style={{width:20,height:20,borderRadius:"50%",background:r.color,display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0}}>
                <Icon name="check" size={12} color="#000"/>
              </div>
            )}
          </button>
        ))}
      </div>

      <Btn variant="primary" full size="lg" disabled={!selected} onClick={()=>setPhase("detail")}>
        Continue <Icon name="arrowR" size={16} color="#000"/>
      </Btn>
    </div>
  );

  // ── Phase: Detail ─────────────────────────────────────────────
  if(phase==="detail") return (
    <div style={{position:"fixed",inset:0,background:T.bg,zIndex:500,overflowY:"auto",padding:`${T.s24}px ${T.s20}px ${T.s40}px`}}>
      <div style={{marginBottom:T.s24}}>
        <div style={{display:"flex",gap:T.s8,alignItems:"center",marginBottom:T.s16}}>
          <div style={{width:36,height:36,borderRadius:"50%",background:`${selected_r?.color}18`,border:`1.5px solid ${selected_r?.color}38`,display:"flex",alignItems:"center",justifyContent:"center"}}>
            <Icon name={selected_r?.icon||"check"} size={16} color={selected_r?.color}/>
          </div>
          <div>
            <div style={{color:selected_r?.color,fontSize:T.sm,fontWeight:700}}>You selected</div>
            <div style={{color:T.white,fontSize:T.base,fontWeight:700}}>{selected_r?.label}</div>
          </div>
        </div>
        <div style={{color:T.white,fontFamily:"'Bebas Neue',sans-serif",fontSize:T.xl,letterSpacing:0.5,marginBottom:T.s6}}>Tell VOLT a bit more</div>
        <div style={{color:T.gray,fontSize:T.sm}}>Select anything that applies. This helps calibrate your next session.</div>
      </div>

      {/* Detail tags */}
      <div style={{display:"flex",flexWrap:"wrap",gap:T.s8,marginBottom:T.s20}}>
        {(DETAIL_OPTIONS[selected]||[]).map(tag=>(
          <button key={tag} onClick={()=>toggleTag(tag)} style={{
            background:detailTags.includes(tag)?`${selected_r?.color}18`:T.surface,
            border:`1px solid ${detailTags.includes(tag)?selected_r?.color:T.border}`,
            color:detailTags.includes(tag)?selected_r?.color:T.gray,
            borderRadius:T.r20,padding:`${T.s8}px ${T.s14}px`,
            fontSize:T.sm,fontWeight:detailTags.includes(tag)?700:400,cursor:"pointer",
            fontFamily:"'DM Sans',sans-serif",transition:"all 0.15s",
          }}>{tag}</button>
        ))}
      </div>

      {/* Free text */}
      <div style={{marginBottom:T.s24}}>
        <div style={{color:T.gray,fontSize:T.xs,letterSpacing:1.3,textTransform:"uppercase",marginBottom:T.s8}}>Anything else? (optional)</div>
        <textarea
          value={freeText}
          onChange={e=>setFreeText(e.target.value)}
          placeholder='e.g. "Left shoulder felt tight on the press" or "Energy was low after the night shift"'
          rows={3}
          style={{width:"100%",background:T.surface,border:`1px solid ${T.border}`,borderRadius:T.r12,padding:T.s14,color:T.white,fontSize:T.sm,lineHeight:1.6,outline:"none",resize:"none",fontFamily:"'DM Sans',sans-serif"}}
        />
      </div>

      <div style={{display:"flex",gap:T.s8}}>
        <Btn variant="outline" onClick={()=>setPhase("rating")} style={{flex:1}}>Back</Btn>
        <Btn variant="primary" full onClick={generateInsights}>
          <Icon name="cpu" size={14} color="#000"/> Get AI Insights
        </Btn>
      </div>
    </div>
  );

  // ── Phase: Insights ───────────────────────────────────────────
  if(phase==="insights") return (
    <div style={{position:"fixed",inset:0,background:T.bg,zIndex:500,overflowY:"auto",padding:`${T.s24}px ${T.s20}px ${T.s40}px`}}>
      <div style={{marginBottom:T.s24}}>
        <div style={{color:T.gray,fontSize:T.xs,letterSpacing:1.6,textTransform:"uppercase",marginBottom:T.s8}}>Post-Workout Analysis</div>
        <div style={{color:T.white,fontFamily:"'Bebas Neue',sans-serif",fontSize:T.disp,letterSpacing:1,lineHeight:0.92}}>VOLT<br/><span style={{color:T.volt}}>INSIGHTS</span></div>
      </div>

      {/* Rating echo */}
      <div style={{background:`${selected_r?.color}10`,border:`1px solid ${selected_r?.color}28`,borderLeft:`3px solid ${selected_r?.color}`,borderRadius:T.r12,padding:T.s14,marginBottom:T.s20}}>
        <div style={{display:"flex",gap:T.s10,alignItems:"center"}}>
          <Icon name={selected_r?.icon||"check"} size={16} color={selected_r?.color}/>
          <div>
            <div style={{color:selected_r?.color,fontSize:T.sm,fontWeight:700}}>{selected_r?.label}</div>
            {detailTags.length>0&&<div style={{color:T.gray,fontSize:T.xs,marginTop:T.s4}}>{detailTags.join(" · ")}</div>}
          </div>
        </div>
        {freeText&&<div style={{color:T.offwhite,fontSize:T.sm,marginTop:T.s10,fontStyle:"italic",paddingTop:T.s10,borderTop:`1px solid ${selected_r?.color}20`}}>"{freeText}"</div>}
      </div>

      {/* AI insights */}
      {loading?(
        <div style={{background:T.surface,border:`1px solid ${T.volt}28`,borderRadius:T.r14,padding:T.s20,marginBottom:T.s20}}>
          <div style={{display:"flex",gap:T.s10,alignItems:"center",marginBottom:T.s16}}>
            <Icon name="cpu" size={14} color={T.volt}/>
            <span style={{color:T.volt,fontSize:T.sm,fontWeight:700}}>Analyzing session...</span>
          </div>
          <div style={{display:"flex",gap:T.s8,alignItems:"center"}}>
            <Dots/>
            <span style={{color:T.gray,fontSize:T.sm}}>Cross-referencing fatigue, volume, and recovery data</span>
          </div>
        </div>
      ):(
        <div style={{background:`linear-gradient(135deg,#0d1800,#101f00)`,border:`1px solid ${T.volt}30`,borderRadius:T.r14,padding:T.s20,marginBottom:T.s20}}>
          <div style={{display:"flex",gap:T.s8,alignItems:"center",marginBottom:T.s14}}>
            <div style={{width:28,height:28,borderRadius:T.r6,background:`${T.volt}18`,border:`1px solid ${T.volt}30`,display:"flex",alignItems:"center",justifyContent:"center"}}>
              <Icon name="cpu" size={13} color={T.volt}/>
            </div>
            <span style={{color:T.volt,fontSize:T.sm,fontWeight:700}}>VOLT Analysis</span>
          </div>
          <div style={{color:T.offwhite,fontSize:T.sm,lineHeight:1.8,whiteSpace:"pre-wrap"}}>{insights}</div>
        </div>
      )}

      {/* NSV check */}
      {sessionStats.prs > 0 && !loading && (
        <div style={{background:T.greenSoft,border:`1px solid ${T.green}28`,borderRadius:T.r12,padding:T.s14,marginBottom:T.s20,display:"flex",gap:T.s12,alignItems:"center"}}>
          <div style={{width:36,height:36,borderRadius:"50%",background:`${T.green}20`,border:`1.5px solid ${T.green}40`,display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0}}>
            <Icon name="star" size={16} color={T.green}/>
          </div>
          <div>
            <div style={{color:T.green,fontSize:T.sm,fontWeight:700,marginBottom:T.s2}}>{sessionStats.prs} Personal Record{sessionStats.prs>1?"s":""} Today</div>
            <div style={{color:T.gray,fontSize:T.xs}}>Auto-logged to your PR board and sent to your trainer</div>
          </div>
        </div>
      )}

      {!loading && (
        <div style={{display:"flex",flexDirection:"column",gap:T.s8}}>
          <Btn variant="primary" full size="lg" onClick={onDone}>
            <Icon name="check" size={16} color="#000"/> Done
          </Btn>
          <Btn variant="ghost" color={T.purple} full onClick={()=>{}}>
            <Icon name="share" size={14} color={T.purple}/> Share This Session
          </Btn>
        </div>
      )}
    </div>
  );

  return null;
};

// ═══════════════════════════════════════════════════════════════
// WORKOUT SCREEN
// ═══════════════════════════════════════════════════════════════
const WorkoutScreen = () => {
  const [exerciseIdx, setExerciseIdx] = useState(0);
  const [sets, setSets] = useState(
    EXERCISES.map(()=>[
      {weight:"",reps:"",rpe:null,done:false},
      {weight:"",reps:"",rpe:null,done:false},
      {weight:"",reps:"",rpe:null,done:false},
    ])
  );
  const [elapsed, setElapsed] = useState(0);
  const [restTime, setRestTime] = useState(null);
  const [smartRestReason, setSmartRestReason] = useState("");
  const [chatOpen, setChatOpen] = useState(false);
  const [showRating, setShowRating] = useState(false);
  const [workoutDone, setWorkoutDone] = useState(false);

  // Timer
  useEffect(()=>{
    const id = setInterval(()=>setElapsed(t=>t+1),1000);
    return ()=>clearInterval(id);
  },[]);

  // Rest timer
  useEffect(()=>{
    if(restTime===null||restTime<=0){if(restTime===0)setRestTime(null);return;}
    const id=setTimeout(()=>setRestTime(t=>t-1),1000);
    return()=>clearTimeout(id);
  },[restTime]);

  const fmt = s=>`${Math.floor(s/60)}:${String(s%60).padStart(2,"0")}`;

  const ex = EXERCISES[exerciseIdx];
  const currentSets = sets[exerciseIdx];
  const doneSets = currentSets.filter(s=>s.done).length;
  const totalDone = sets.flat().filter(s=>s.done).length;
  const totalSets = sets.flat().length;
  const totalVolume = sets.flat().reduce((acc,s)=>acc+(Number(s.weight)||185)*(Number(s.reps)||8),0);

  const updateSet = (si,key,val)=>{
    setSets(p=>{
      const n=p.map(e=>e.map(s=>({...s})));
      n[exerciseIdx][si][key]=val;
      return n;
    });
  };

  const completeSet = (si)=>{
    setSets(p=>{
      const n=p.map(e=>e.map(s=>({...s})));
      n[exerciseIdx][si].done=true;
      return n;
    });
    const rpe=currentSets[si].rpe||7;
    let sec=90,reason="Standard rest — 90 seconds";
    if(rpe>=9){sec=180;reason="RPE 9–10 — extending to 3 min for full ATP recovery";}
    else if(rpe>=8){sec=120;reason="RPE 8 — adding 30s for nervous system recovery";}
    setRestTime(sec);setSmartRestReason(reason);
  };

  const sessionContext = {
    exerciseIndex:exerciseIdx,
    setsCompleted:totalDone,
    elapsed:fmt(elapsed),
  };

  const sessionStats = {
    elapsed:fmt(elapsed),
    setsCompleted:totalDone,
    volumeTotal:Math.round(totalVolume).toLocaleString(),
    prs:1,
  };

  const isLastExercise = exerciseIdx===EXERCISES.length-1;
  const allCurrentSetsDone = currentSets.every(s=>s.done);

  if(workoutDone) return (
    <div style={{display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center",minHeight:"100vh",padding:T.s20,textAlign:"center"}}>
      <Icon name="trophy" size={48} color={T.volt} style={{marginBottom:T.s16}}/>
      <div style={{color:T.volt,fontFamily:"'Bebas Neue',sans-serif",fontSize:T.disp,letterSpacing:2}}>ALL DONE</div>
      <div style={{color:T.gray,fontSize:T.sm,marginTop:T.s8}}>Great work. Rest up.</div>
    </div>
  );

  if(showRating) return (
    <PostWorkoutRating sessionStats={sessionStats} onDone={()=>setWorkoutDone(true)}/>
  );

  return (
    <div style={{minHeight:"100vh",background:T.bg,fontFamily:"'DM Sans',sans-serif",color:T.white}}>

      {/* Topbar */}
      <div style={{
        position:"sticky",top:0,zIndex:100,
        background:`${T.bg}f4`,backdropFilter:"blur(20px)",
        borderBottom:`1px solid ${T.border}`,
        padding:`${T.s10}px ${T.s20}px`,
        display:"flex",alignItems:"center",justifyContent:"space-between",
      }}>
        <div style={{fontFamily:"'Bebas Neue',sans-serif",fontSize:20,letterSpacing:5}}>
          <span style={{color:T.volt}}>VOLT</span><span style={{color:T.white}}>AI</span>
        </div>
        <div style={{display:"flex",gap:T.s12,alignItems:"center"}}>
          <div style={{background:T.surface,border:`1px solid ${T.border}`,borderRadius:T.r8,padding:`${T.s6}px ${T.s12}px`,textAlign:"center"}}>
            <div style={{color:T.volt,fontFamily:"'Bebas Neue',sans-serif",fontSize:T.lg,lineHeight:1}}>{fmt(elapsed)}</div>
            <div style={{color:T.gray,fontSize:T.xs,marginTop:1}}>Elapsed</div>
          </div>
          <div style={{background:T.surface,border:`1px solid ${T.border}`,borderRadius:T.r8,padding:`${T.s6}px ${T.s12}px`,textAlign:"center"}}>
            <div style={{color:T.white,fontFamily:"'Bebas Neue',sans-serif",fontSize:T.lg,lineHeight:1}}>{totalDone}/{totalSets}</div>
            <div style={{color:T.gray,fontSize:T.xs,marginTop:1}}>Sets</div>
          </div>
        </div>
      </div>

      {/* Session progress bar */}
      <div style={{height:3,background:T.surface}}>
        <div style={{height:"100%",background:`linear-gradient(90deg,${T.volt}80,${T.volt})`,width:`${(totalDone/totalSets)*100}%`,transition:"width 0.4s ease"}}/>
      </div>

      {/* Rest timer banner */}
      {restTime!==null&&restTime>0&&(
        <div style={{
          background:`linear-gradient(135deg,#0d1800,#101f00)`,
          borderBottom:`1px solid ${T.volt}30`,
          padding:`${T.s12}px ${T.s20}px`,
          display:"flex",justifyContent:"space-between",alignItems:"center",
        }}>
          <div>
            <div style={{display:"flex",gap:T.s6,alignItems:"center",marginBottom:T.s4}}>
              <Icon name="timer" size={13} color={T.volt}/>
              <span style={{color:T.volt,fontSize:T.xs,fontWeight:700,letterSpacing:0.5}}>Smart Rest</span>
            </div>
            <div style={{color:T.offwhite,fontSize:T.xs,lineHeight:1.4}}>{smartRestReason}</div>
          </div>
          <div style={{textAlign:"right",flexShrink:0,marginLeft:T.s12}}>
            <div style={{color:T.volt,fontFamily:"'Bebas Neue',sans-serif",fontSize:T.xxl,letterSpacing:1}}>{fmt(restTime)}</div>
            <button onClick={()=>setRestTime(0)} style={{background:"none",border:`1px solid ${T.volt}30`,borderRadius:T.r6,color:T.volt,fontSize:T.xs,padding:`${T.s2}px ${T.s8}px`,cursor:"pointer",marginTop:T.s4}}>Skip</button>
          </div>
        </div>
      )}

      {/* Exercise nav strip */}
      <div style={{padding:`${T.s12}px ${T.s20}px`,display:"flex",gap:T.s6,overflowX:"auto",borderBottom:`1px solid ${T.border}`}}>
        {EXERCISES.map((e,i)=>{
          const done=sets[i].every(s=>s.done);
          const active=i===exerciseIdx;
          return (
            <button key={i} onClick={()=>setExerciseIdx(i)} style={{
              background:active?T.volt:done?`${T.green}18`:T.surface,
              border:`1px solid ${active?T.volt:done?T.green:T.border}`,
              borderRadius:T.r8,padding:`${T.s6}px ${T.s10}px`,
              color:active?"#000":done?T.green:T.gray,
              fontSize:T.xs,fontWeight:700,cursor:"pointer",whiteSpace:"nowrap",flexShrink:0,
            }}>{i+1}. {e.name.split(" ")[0]}{done&&" ✓"}</button>
          );
        })}
      </div>

      {/* Main content — padded for chat bar */}
      <div style={{padding:`${T.s16}px ${T.s20}px`,paddingBottom:chatOpen?`${380+T.s20}px`:`${72+T.s20}px`}}>

        {/* Exercise header */}
        <div style={{marginBottom:T.s16}}>
          <div style={{color:T.gray,fontSize:T.xs,letterSpacing:1.4,textTransform:"uppercase",marginBottom:T.s4}}>{ex.muscle}</div>
          <div style={{color:T.white,fontFamily:"'Bebas Neue',sans-serif",fontSize:T.xxl,letterSpacing:0.5,lineHeight:1,marginBottom:T.s6}}>{ex.name}</div>
          <div style={{display:"flex",gap:T.s10,alignItems:"center",flexWrap:"wrap"}}>
            <Badge color={T.volt}>{ex.target}</Badge>
            <span style={{color:T.gray,fontSize:T.sm}}>Last: {ex.last}</span>
          </div>
        </div>

        {/* AI tip */}
        <div style={{background:`${T.volt}08`,border:`1px solid ${T.volt}20`,borderRadius:T.r10,padding:`${T.s8}px ${T.s12}px`,marginBottom:T.s16,display:"flex",gap:T.s8,alignItems:"flex-start"}}>
          <Icon name="cpu" size={13} color={T.volt} style={{marginTop:1}}/>
          <div style={{color:T.voltDim,fontSize:T.sm,lineHeight:1.5}}>{ex.tip}</div>
        </div>

        {/* Sets table */}
        <div style={{background:T.surface,border:`1px solid ${T.border}`,borderRadius:T.r14,overflow:"hidden",marginBottom:T.s16}}>
          {/* Header */}
          <div style={{display:"grid",gridTemplateColumns:"32px 1fr 1fr 72px 40px",gap:T.s8,padding:`${T.s10}px ${T.s14}px`,borderBottom:`1px solid ${T.border}`}}>
            {["Set","Weight","Reps","RPE",""].map((h,i)=>(
              <div key={i} style={{color:T.gray,fontSize:T.xs,letterSpacing:1.1,textTransform:"uppercase",textAlign:"center"}}>{h}</div>
            ))}
          </div>

          {currentSets.map((set,si)=>(
            <div key={si} style={{
              display:"grid",gridTemplateColumns:"32px 1fr 1fr 72px 40px",gap:T.s8,
              padding:`${T.s10}px ${T.s14}px`,
              borderBottom:si<2?`1px solid ${T.border}`:"none",
              background:set.done?`${T.green}06`:"transparent",
              transition:"background 0.3s",
              alignItems:"center",
            }}>
              <div style={{color:set.done?T.green:T.gray,fontSize:T.sm,fontWeight:700,textAlign:"center",fontFamily:"'Bebas Neue',sans-serif",fontSize:T.lg}}>{si+1}</div>
              <input
                value={set.weight||"185"}
                onChange={e=>updateSet(si,"weight",e.target.value)}
                disabled={set.done}
                style={{
                  background:set.done?"transparent":T.surfaceB,
                  border:`1px solid ${set.done?"transparent":T.border}`,
                  borderRadius:T.r6,padding:`${T.s8}px ${T.s6}px`,
                  color:set.done?T.green:T.white,fontSize:T.base,
                  textAlign:"center",outline:"none",
                  fontFamily:"'Bebas Neue',sans-serif",fontSize:T.lg,
                }}
              />
              <input
                value={set.reps||"8"}
                onChange={e=>updateSet(si,"reps",e.target.value)}
                disabled={set.done}
                style={{
                  background:set.done?"transparent":T.surfaceB,
                  border:`1px solid ${set.done?"transparent":T.border}`,
                  borderRadius:T.r6,padding:`${T.s8}px ${T.s6}px`,
                  color:set.done?T.green:T.white,
                  textAlign:"center",outline:"none",
                  fontFamily:"'Bebas Neue',sans-serif",fontSize:T.lg,
                }}
              />
              <div style={{display:"flex",gap:T.s4,justifyContent:"center"}}>
                {[7,8,9,10].map(n=>(
                  <button key={n} onClick={()=>!set.done&&updateSet(si,"rpe",n)} style={{
                    width:14,height:14,borderRadius:T.r2,flexShrink:0,
                    background:set.rpe===n?(n>=9?T.red:n>=8?T.amber:T.green):`${T.surfaceC}`,
                    border:`1px solid ${set.rpe===n?(n>=9?T.red:n>=8?T.amber:T.green):T.border}`,
                    cursor:set.done?"default":"pointer",
                    transition:"all 0.1s",
                  }}/>
                ))}
              </div>
              <button
                onClick={()=>!set.done&&completeSet(si)}
                disabled={set.done}
                style={{
                  width:36,height:36,borderRadius:"50%",
                  background:set.done?`${T.green}20`:"none",
                  border:`2px solid ${set.done?T.green:T.grayDim}`,
                  color:set.done?T.green:T.gray,
                  cursor:set.done?"default":"pointer",
                  display:"flex",alignItems:"center",justifyContent:"center",
                  transition:"all 0.2s",
                }}
              >
                {set.done&&<Icon name="check" size={14} color={T.green}/>}
              </button>
            </div>
          ))}
        </div>

        {/* Navigation */}
        <div style={{display:"flex",gap:T.s8,marginBottom:T.s12}}>
          <Btn variant="outline" disabled={exerciseIdx===0} onClick={()=>setExerciseIdx(i=>i-1)} style={{flex:1}}>
            <Icon name="arrowL" size={14} color={T.gray}/> Prev
          </Btn>
          {isLastExercise&&allCurrentSetsDone?(
            <Btn variant="primary" full onClick={()=>setShowRating(true)} size="md" style={{flex:2}}>
              Finish Workout <Icon name="trophy" size={14} color="#000"/>
            </Btn>
          ):(
            <Btn variant="primary" color={T.volt} onClick={()=>setExerciseIdx(i=>Math.min(EXERCISES.length-1,i+1))} style={{flex:2}} disabled={exerciseIdx===EXERCISES.length-1}>
              Next <Icon name="arrowR" size={14} color="#000"/>
            </Btn>
          )}
        </div>

        {/* End workout early */}
        <button onClick={()=>setShowRating(true)} style={{
          width:"100%",background:"none",border:`1px solid ${T.border}`,
          borderRadius:T.r10,padding:`${T.s10}px 0`,
          color:T.gray,fontSize:T.sm,cursor:"pointer",fontFamily:"'DM Sans',sans-serif",
        }}>End workout early</button>
      </div>

      {/* CHAT BAR */}
      <ChatBar
        exercise={ex}
        sessionContext={sessionContext}
        expanded={chatOpen}
        onToggle={()=>setChatOpen(v=>!v)}
      />
    </div>
  );
};

// ═══════════════════════════════════════════════════════════════
// APP
// ═══════════════════════════════════════════════════════════════
export default function App() {
  return (
    <>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Bebas+Neue&family=DM+Sans:wght@400;600;700&display=swap');
        *,*::before,*::after{box-sizing:border-box;margin:0;padding:0;}
        html,body{background:#06060A;}
        ::-webkit-scrollbar{display:none;}
        input,button,textarea{font-family:'DM Sans',sans-serif;}
        input::placeholder,textarea::placeholder{color:#68687A;}
        input[type="range"]{-webkit-appearance:none;appearance:none;height:3px;background:#1C1C26;border-radius:2px;outline:none;cursor:pointer;}
        input[type="range"]::-webkit-slider-thumb{-webkit-appearance:none;appearance:none;width:20px;height:20px;border-radius:50%;background:#C8FF00;cursor:pointer;border:2px solid #06060A;}
        @keyframes dot{0%,80%,100%{transform:scale(0.6);opacity:0.3}40%{transform:scale(1);opacity:1}}
        @keyframes pulse{0%,100%{box-shadow:0 0 0 0 rgba(255,61,61,0.4)}50%{box-shadow:0 0 0 8px rgba(255,61,61,0)}}
        button:focus-visible{outline:2px solid #C8FF00;outline-offset:2px;}
        textarea{font-family:'DM Sans',sans-serif;}
        input:disabled{opacity:0.7;}
      `}</style>
      <div style={{maxWidth:430,margin:"0 auto",minHeight:"100vh",background:T.bg,fontFamily:"'DM Sans',sans-serif",color:T.white}}>
        <WorkoutScreen/>
      </div>
    </>
  );
}
