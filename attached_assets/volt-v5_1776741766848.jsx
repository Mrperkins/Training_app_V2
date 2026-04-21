import { useState, useEffect, useRef } from "react";

// ── Design Tokens ────────────────────────────────────────────────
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
  rose:"#FF5580",  roseSoft:"rgba(255,85,128,0.08)",
  teal:"#00C4B4",  tealSoft:"rgba(0,196,180,0.08)",

  // Type scale
  micro:9, xs:10, sm:12, base:14, md:16, lg:20, xl:24, xxl:32, disp:40, hero:52,

  // Spacing
  s2:2,s4:4,s6:6,s8:8,s10:10,s12:12,s14:14,s16:16,s20:20,s24:24,s28:28,s32:32,s40:40,s48:48,

  // Radius
  r4:4,r6:6,r8:8,r10:10,r12:12,r14:14,r16:16,r20:20,r24:24,r32:32,
};

// ── PATHWAYS ─────────────────────────────────────────────────────
const PATHWAYS = {
  fatLoss:     { label:"Fat Loss",         color:T.blue,   icon:"flame",    tagline:"Sustainable deficit. Lean for life." },
  hypertrophy: { label:"Hypertrophy",      color:T.volt,   icon:"bolt",     tagline:"Progressive overload. Maximum muscle." },
  recomp:      { label:"Body Recomp",      color:T.purple, icon:"refresh",  tagline:"Burn fat. Build muscle. Simultaneously." },
  rehab:       { label:"Rehabilitation",   color:T.teal,   icon:"shield",   tagline:"Clinical recovery. Pain-free movement." },
  wedding:     { label:"Wedding Prep",     color:T.rose,   icon:"heart",    tagline:"Look and feel extraordinary on your day." },
  postpartum:  { label:"Postpartum",       color:T.amber,  icon:"sun",      tagline:"Safe, validated recovery for new mothers." },
};

// ── SVG Icons ─────────────────────────────────────────────────────
const PATHS = {
  bolt:      "M13 2L4.5 13H11L9 22L19.5 9H13L13 2Z",
  flame:     "M12 2c0 0-5 5.5-5 10a5 5 0 0010 0C17 7.5 12 2 12 2zM9 16c-.3-1.2.4-2.5 1-3.5.6 1 1.3 2.3 1 3.5a2 2 0 01-2 0z",
  shield:    "M12 2L3 7v5c0 5.5 3.8 10.7 9 12 5.2-1.3 9-6.5 9-12V7L12 2z",
  heart:     "M20.84 4.61a5.5 5.5 0 00-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 00-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 000-7.78z",
  sun:       "M12 2v2M12 20v2M4.22 4.22l1.42 1.42M18.36 18.36l1.42 1.42M2 12h2M20 12h2M4.22 19.78l1.42-1.42M18.36 5.64l1.42-1.42M12 6a6 6 0 100 12A6 6 0 0012 6z",
  refresh:   "M23 4v6h-6M1 20v-6h6M3.5 9a9 9 0 0114.8-3.4L23 10M1 14l4.7 4.4A9 9 0 0020.5 15",
  home:      "M3 9l9-7 9 7v11a2 2 0 01-2 2H5a2 2 0 01-2-2zM9 22V12h6v10",
  users:     "M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2M9 7a4 4 0 100 8 4 4 0 000-8zM23 21v-2a4 4 0 00-3-3.87M16 3.13a4 4 0 010 7.75",
  video:     "M23 7l-7 5 7 5V7zM1 5h15a2 2 0 012 2v10a2 2 0 01-2 2H1a2 2 0 01-2-2V7a2 2 0 012-2z",
  mail:      "M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2zM22 6l-10 7L2 6",
  check:     "M20 6L9 17l-5-5",
  close:     "M18 6L6 18M6 6l12 12",
  arrowR:    "M5 12h14M12 5l7 7-7 7",
  arrowL:    "M19 12H5M12 19l-7-7 7-7",
  plus:      "M12 5v14M5 12h14",
  warning:   "M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0zM12 9v4M12 17h.01",
  cpu:       "M9 1v3M15 1v3M9 20v3M15 20v3M1 9h3M1 15h3M20 9h3M20 15h3M4 4h16a2 2 0 012 2v12a2 2 0 01-2 2H4a2 2 0 01-2-2V6a2 2 0 012-2zM9 9h6v6H9z",
  mic:       "M12 1a3 3 0 00-3 3v8a3 3 0 006 0V4a3 3 0 00-3-3zM19 10v2a7 7 0 01-14 0v-2M12 19v4M8 23h8",
  swap:      "M17 1l4 4-4 4M3 11V9a4 4 0 014-4h14M7 23l-4-4 4-4M21 13v2a4 4 0 01-4 4H3",
  activity:  "M22 12h-4l-3 9L9 3l-3 9H2",
  trophy:    "M6 9H4.5a2.5 2.5 0 010-5H6M18 9h1.5a2.5 2.5 0 000-5H18M4 22h16M12 17v5M6 4h12v9a6 6 0 01-12 0z",
  trendUp:   "M23 6L13.5 15.5l-5-5L1 18M17 6h6v6",
  moon:      "M21 12.79A9 9 0 1111.21 3 7 7 0 0021 12.79z",
  camera:    "M23 19a2 2 0 01-2 2H3a2 2 0 01-2-2V8a2 2 0 012-2h4l2-3h6l2 3h4a2 2 0 012 2zM12 9a4 4 0 100 8 4 4 0 000-8z",
  send:      "M22 2L11 13M22 2L15 22l-4-9-9-4 20-7z",
  bar:       "M18 20V10M12 20V4M6 20v-6",
  play:      "M5 3l14 9-14 9V3z",
  eye:       "M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8zM12 9a3 3 0 100 6 3 3 0 000-6z",
  refresh2:  "M23 4v6h-6M1 20v-6h6M3.51 9a9 9 0 0114.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0020.49 15",
  sparkle:   "M12 2l2.4 7.4H22l-6.2 4.5 2.4 7.4L12 17l-6.2 4.3 2.4-7.4L2 9.4h7.6L12 2z",
  brain:     "M9.5 2A2.5 2.5 0 007 4.5v.5a3 3 0 00-3 3 3 3 0 001 2.24V12a4 4 0 004 4h8a4 4 0 004-4v-1.76A3 3 0 0022 8a3 3 0 00-3-3v-.5A2.5 2.5 0 0016.5 2h-7z",
  leaf:      "M2 22c1-1 2-2 3-3 2.5-2.5 5-4 8-5 3.5-1 7-.5 10 1-1 3-2.5 5.5-5 7.5-3 2.5-6.5 3.5-10 3-2-.3-4-1-6-3.5z",
};

const Icon = ({name,size=16,color=T.gray,style={}}) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" style={{display:"block",flexShrink:0,...style}}>
    <path d={PATHS[name]||""}/>
  </svg>
);

// ── Primitives ────────────────────────────────────────────────────
const Badge = ({children,color=T.volt,size="md"}) => (
  <span style={{background:`${color}18`,border:`1px solid ${color}38`,color,fontSize:size==="sm"?T.micro:T.xs,fontWeight:700,letterSpacing:1.3,textTransform:"uppercase",padding:size==="sm"?"1px 5px":"2px 7px",borderRadius:T.r4,fontFamily:"'Bebas Neue',sans-serif",whiteSpace:"nowrap",display:"inline-block"}}>{children}</span>
);

const Bar = ({value,color=T.volt,height=3,bg}) => (
  <div style={{background:bg||T.surfaceC,borderRadius:height,height,overflow:"hidden"}}>
    <div style={{height:"100%",borderRadius:height,width:`${Math.min(100,Math.max(0,value))}%`,background:`linear-gradient(90deg,${color}70,${color})`,transition:"width 0.6s cubic-bezier(.4,0,.2,1)"}}/>
  </div>
);

const Avatar = ({name,size=40,color=T.volt,dot}) => {
  const init=name.split(" ").map(n=>n[0]).join("").slice(0,2).toUpperCase();
  return (
    <div style={{position:"relative",flexShrink:0}}>
      <div style={{width:size,height:size,borderRadius:"50%",background:`${color}12`,border:`1.5px solid ${color}38`,display:"flex",alignItems:"center",justifyContent:"center",fontFamily:"'Bebas Neue',sans-serif",fontSize:size*0.32,color,letterSpacing:0.5}}>{init}</div>
      {dot&&<div style={{position:"absolute",bottom:0,right:0,width:9,height:9,borderRadius:"50%",background:dot==="alert"?T.red:dot==="warn"?T.amber:T.green,border:`2px solid ${T.bg}`}}/>}
    </div>
  );
};

const Tile = ({label,value,sub,accent=T.white,icon,trend}) => (
  <div style={{background:T.surface,border:`1px solid ${T.border}`,borderRadius:T.r12,padding:T.s14,flex:1,minWidth:0}}>
    {icon&&<div style={{marginBottom:T.s6}}><Icon name={icon} size={14} color={accent}/></div>}
    <div style={{color:T.gray,fontSize:T.xs,letterSpacing:1.3,textTransform:"uppercase",marginBottom:T.s6}}>{label}</div>
    <div style={{display:"flex",alignItems:"flex-end",gap:T.s4}}>
      <div style={{color:accent,fontFamily:"'Bebas Neue',sans-serif",fontSize:T.xl,letterSpacing:0.5,lineHeight:1}}>{value}</div>
      {trend!==undefined&&<div style={{color:trend>0?T.green:T.amber,fontSize:T.xs,fontWeight:700,paddingBottom:2}}>{trend>0?"+":""}{trend}%</div>}
    </div>
    {sub&&<div style={{color:T.gray,fontSize:T.xs,marginTop:T.s4}}>{sub}</div>}
  </div>
);

const Btn = ({children,variant="primary",color,onClick,full,size="md",disabled,style:sx={}}) => {
  const ac=color||T.volt;
  const sz=size==="sm"?{padding:`${T.s6}px ${T.s12}px`,fontSize:T.xs,letterSpacing:0.5,fontFamily:"'DM Sans',sans-serif"}:size==="lg"?{padding:`${T.s16}px ${T.s24}px`,fontSize:T.md,letterSpacing:1.5,fontFamily:"'Bebas Neue',sans-serif"}:{padding:`${T.s12}px ${T.s20}px`,fontSize:T.sm,letterSpacing:1.2,fontFamily:"'Bebas Neue',sans-serif"};
  const v=variant==="primary"?{background:ac,border:"none",color:"#000"}:variant==="outline"?{background:"none",border:`1px solid ${T.border}`,color:T.offwhite}:{background:`${ac}14`,border:`1px solid ${ac}28`,color:ac};
  return <button onClick={onClick} disabled={disabled} style={{...sz,...v,width:full?"100%":"auto",borderRadius:T.r10,cursor:disabled?"not-allowed":"pointer",opacity:disabled?0.4:1,display:"flex",alignItems:"center",justifyContent:"center",gap:T.s8,fontWeight:700,textTransform:"uppercase",transition:"opacity 0.15s",...sx}}>{children}</button>;
};

const callAI = async (system,prompt) => {
  const r=await fetch("https://api.anthropic.com/v1/messages",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({model:"claude-sonnet-4-20250514",max_tokens:1000,system,messages:[{role:"user",content:prompt}]})});
  const d=await r.json();return d.content?.[0]?.text||"";
};

const Dots = ({color=T.volt}) => (
  <div style={{display:"flex",gap:T.s6}}>{[0,1,2].map(i=><div key={i} style={{width:6,height:6,borderRadius:"50%",background:color,animation:`dot 1.2s ${i*0.2}s infinite`}}/>)}</div>
);

// ═══════════════════════════════════════════════════════════════
// PATHWAY SELECTION
// ═══════════════════════════════════════════════════════════════
const PathwaySelect = ({onSelect}) => {
  const [hover,setHover]=useState(null);
  return (
    <div style={{padding:`0 0 ${T.s32*2}px`}}>
      <div style={{padding:`${T.s32}px ${T.s20}px ${T.s24}px`}}>
        <div style={{color:T.gray,fontSize:T.xs,letterSpacing:1.6,textTransform:"uppercase",marginBottom:T.s8}}>Your Journey</div>
        <div style={{color:T.white,fontFamily:"'Bebas Neue',sans-serif",fontSize:T.disp,letterSpacing:1,lineHeight:0.92}}>
          CHOOSE YOUR<br/><span style={{color:T.volt}}>PATHWAY</span>
        </div>
        <div style={{color:T.offwhite,fontSize:T.sm,lineHeight:1.65,marginTop:T.s14,maxWidth:320}}>
          Every pathway includes an adaptive AI plan, validated nutrition guidance, and science-backed supplement protocols — all modifiable by you or your trainer.
        </div>
      </div>
      <div style={{padding:`0 ${T.s20}px`}}>
        {Object.entries(PATHWAYS).map(([key,pw])=>(
          <div key={key} onClick={()=>onSelect(key)}
            onMouseEnter={()=>setHover(key)} onMouseLeave={()=>setHover(null)}
            style={{background:hover===key?`${pw.color}0A`:T.surface,border:`1px solid ${hover===key?pw.color+"40":T.border}`,borderLeft:`3px solid ${pw.color}`,borderRadius:T.r14,padding:T.s16,marginBottom:T.s10,cursor:"pointer",transition:"all 0.2s"}}>
            <div style={{display:"flex",gap:T.s14,alignItems:"center"}}>
              <div style={{width:44,height:44,borderRadius:T.r10,background:`${pw.color}12`,border:`1px solid ${pw.color}28`,display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0}}>
                <Icon name={pw.icon} size={20} color={pw.color}/>
              </div>
              <div style={{flex:1}}>
                <div style={{display:"flex",justifyContent:"space-between",alignItems:"center"}}>
                  <div style={{color:T.white,fontSize:T.md,fontWeight:700}}>{pw.label}</div>
                  {(key==="rehab"||key==="postpartum")&&<Badge color={T.teal} size="sm">Clinical</Badge>}
                  {key==="wedding"&&<Badge color={T.rose} size="sm">Specialized</Badge>}
                </div>
                <div style={{color:T.gray,fontSize:T.sm,marginTop:T.s4}}>{pw.tagline}</div>
              </div>
              <Icon name="arrowR" size={16} color={T.gray}/>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

// ═══════════════════════════════════════════════════════════════
// ATHLETE DASHBOARD (with Life Happens + NSV + Focus Mode)
// ═══════════════════════════════════════════════════════════════
const AthleteDashboard = ({pathway,onNav}) => {
  const [checkinDone,setCheckinDone]=useState(false);
  const [sleep,setSleep]=useState(6);
  const [energy,setEnergy]=useState(7);
  const [pain,setPain]=useState(false);
  const [adapted,setAdapted]=useState(null);
  const [adapting,setAdapting]=useState(false);
  const [showNSV,setShowNSV]=useState(true);
  const [focusMode,setFocusMode]=useState(false);

  const pw=PATHWAYS[pathway]||PATHWAYS.hypertrophy;

  const runMorningAdapt=async()=>{
    setAdapting(true);
    const context=`User is in ${pw.label} pathway. Sleep last night: ${sleep} hours. Energy level: ${energy}/10. Pain reported: ${pain?"Yes":"No"}. Today's scheduled session: Push Day A (heavy compound movements).`;
    const txt=await callAI(
      "You are VOLT AI's adaptive scheduling engine. Given a user's biometric check-in, decide whether to proceed with today's planned session, modify it, or swap it. Be specific. 2–3 sentences. If sleep <6 or energy <5, recommend a lighter adaptive session or mobility flow. For postpartum/rehab users always err on the side of regression.",
      context
    ).catch(()=>"Proceeding with today's session with modified intensity.");
    setAdapted(txt);setAdapting(false);setCheckinDone(true);
  };

  const nsv={label:"Resting HR dropped 4 bpm",sub:"Cardiovascular improvement confirmed — 3 week trend",color:T.green};
  const streakColor=pw.color;

  if(focusMode) return (
    <div style={{position:"fixed",inset:0,background:T.bg,display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center",padding:T.s20,zIndex:500}}>
      <div style={{color:T.gray,fontSize:T.xs,letterSpacing:1.6,textTransform:"uppercase",marginBottom:T.s16}}>Focus Mode · Set 2 of 3</div>
      <div style={{color:T.white,fontFamily:"'Bebas Neue',sans-serif",fontSize:T.hero,letterSpacing:1,textAlign:"center",lineHeight:0.9,marginBottom:T.s24}}>
        BENCH<br/><span style={{color:pw.color}}>PRESS</span>
      </div>
      <div style={{color:pw.color,fontFamily:"'Bebas Neue',sans-serif",fontSize:60,letterSpacing:2,marginBottom:T.s8}}>185<span style={{fontSize:T.xl,color:T.gray}}>lbs</span></div>
      <div style={{color:T.gray,fontSize:T.lg,marginBottom:T.s40}}>8 reps target</div>
      <div style={{background:T.surface,border:`2px solid ${pw.color}`,borderRadius:T.r24,padding:`${T.s20}px ${T.s40}px`,marginBottom:T.s24}}>
        <div style={{color:pw.color,fontFamily:"'Bebas Neue',sans-serif",fontSize:72,letterSpacing:2,lineHeight:1}}>1:30</div>
        <div style={{color:T.gray,fontSize:T.sm,textAlign:"center",marginTop:T.s4}}>Rest remaining</div>
      </div>
      <Btn variant="primary" color={pw.color} size="lg" onClick={()=>setFocusMode(false)}>
        <Icon name="close" size={16} color="#000"/> Exit Focus
      </Btn>
    </div>
  );

  return (
    <div style={{padding:`0 0 ${T.s32*3}px`}}>
      {/* Header */}
      <div style={{padding:`${T.s20}px ${T.s20}px ${T.s16}px`}}>
        <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start"}}>
          <div>
            <div style={{color:T.gray,fontSize:T.xs,letterSpacing:1.5,textTransform:"uppercase",marginBottom:T.s6}}>Mon · Apr 20</div>
            <div style={{color:T.white,fontFamily:"'Bebas Neue',sans-serif",fontSize:T.disp,letterSpacing:1,lineHeight:0.92}}>
              GOOD<br/><span style={{color:pw.color}}>MORNING</span>
            </div>
          </div>
          <div style={{textAlign:"right"}}>
            <Badge color={pw.color}>{pw.label}</Badge>
            <div style={{color:T.gray,fontSize:T.xs,marginTop:T.s8}}>Week 6 / 12</div>
            <div style={{color:T.amber,fontSize:T.sm,fontWeight:700,marginTop:T.s2}}>12 day streak</div>
          </div>
        </div>
      </div>

      {/* NSV Banner — non-punitive, adherence-neutral */}
      {showNSV&&(
        <div style={{padding:`0 ${T.s20}px ${T.s16}px`}}>
          <div style={{background:T.greenSoft,border:`1px solid ${T.green}30`,borderRadius:T.r14,padding:T.s14,display:"flex",gap:T.s12,alignItems:"center"}}>
            <div style={{width:36,height:36,borderRadius:"50%",background:`${T.green}20`,border:`1.5px solid ${T.green}40`,display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0}}>
              <Icon name="trophy" size={16} color={T.green}/>
            </div>
            <div style={{flex:1}}>
              <div style={{color:T.green,fontSize:T.sm,fontWeight:700,marginBottom:T.s2}}>Non-Scale Victory</div>
              <div style={{color:T.offwhite,fontSize:T.sm}}>{nsv.label}</div>
              <div style={{color:T.gray,fontSize:T.xs,marginTop:T.s2}}>{nsv.sub}</div>
            </div>
            <button onClick={()=>setShowNSV(false)} style={{background:"none",border:"none",cursor:"pointer"}}><Icon name="close" size={14} color={T.gray}/></button>
          </div>
        </div>
      )}

      {/* Morning Check-In — Life Happens Engine */}
      {!checkinDone&&(
        <div style={{padding:`0 ${T.s20}px ${T.s20}px`}}>
          <div style={{background:T.surface,border:`1px solid ${T.volt}28`,borderRadius:T.r16,padding:T.s20}}>
            <div style={{display:"flex",gap:T.s8,alignItems:"center",marginBottom:T.s16}}>
              <div style={{width:28,height:28,borderRadius:T.r6,background:`${T.volt}18`,border:`1px solid ${T.volt}30`,display:"flex",alignItems:"center",justifyContent:"center"}}>
                <Icon name="cpu" size={13} color={T.volt}/>
              </div>
              <div>
                <div style={{color:T.volt,fontSize:T.sm,fontWeight:700}}>Morning Check-In</div>
                <div style={{color:T.gray,fontSize:T.xs}}>VOLT adapts today's session to how you actually feel</div>
              </div>
            </div>

            <div style={{marginBottom:T.s14}}>
              <div style={{display:"flex",justifyContent:"space-between",marginBottom:T.s8}}>
                <span style={{color:T.offwhite,fontSize:T.sm,fontWeight:600}}>Sleep last night</span>
                <span style={{color:sleep>=7?T.green:sleep>=5?T.amber:T.red,fontFamily:"'Bebas Neue',sans-serif",fontSize:T.lg}}>{sleep}h</span>
              </div>
              <input type="range" min={2} max={10} step={0.5} value={sleep} onChange={e=>setSleep(Number(e.target.value))} style={{width:"100%",accentColor:sleep>=7?T.green:sleep>=5?T.amber:T.red}}/>
            </div>

            <div style={{marginBottom:T.s16}}>
              <div style={{display:"flex",justifyContent:"space-between",marginBottom:T.s8}}>
                <span style={{color:T.offwhite,fontSize:T.sm,fontWeight:600}}>Energy level</span>
                <span style={{color:energy>=7?T.green:energy>=4?T.amber:T.red,fontFamily:"'Bebas Neue',sans-serif",fontSize:T.lg}}>{energy}/10</span>
              </div>
              <input type="range" min={1} max={10} value={energy} onChange={e=>setEnergy(Number(e.target.value))} style={{width:"100%",accentColor:energy>=7?T.green:energy>=4?T.amber:T.red}}/>
            </div>

            <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",padding:`${T.s10}px ${T.s14}px`,background:T.surfaceB,borderRadius:T.r10,marginBottom:T.s16}}>
              <span style={{color:T.offwhite,fontSize:T.sm}}>Any pain or discomfort?</span>
              <div style={{display:"flex",gap:T.s6}}>
                {["No","Yes"].map(v=>(
                  <button key={v} onClick={()=>setPain(v==="Yes")} style={{background:pain===(v==="Yes")?`${v==="Yes"?T.red:T.green}22`:T.surfaceC,border:`1px solid ${pain===(v==="Yes")?(v==="Yes"?T.red:T.green):T.border}`,color:pain===(v==="Yes")?(v==="Yes"?T.red:T.green):T.gray,borderRadius:T.r8,padding:`${T.s6}px ${T.s14}px`,fontSize:T.sm,fontWeight:700,cursor:"pointer"}}>{v}</button>
                ))}
              </div>
            </div>

            {adapting?<div style={{display:"flex",gap:T.s8,alignItems:"center",padding:T.s12}}><Dots color={T.volt}/><span style={{color:T.gray,fontSize:T.sm}}>Adapting your session...</span></div>:
              <Btn variant="primary" full onClick={runMorningAdapt}><Icon name="cpu" size={14} color="#000"/>Adapt Today's Session</Btn>}
          </div>
        </div>
      )}

      {/* AI Adaptation Result */}
      {adapted&&(
        <div style={{padding:`0 ${T.s20}px ${T.s16}px`}}>
          <div style={{background:`linear-gradient(135deg,#0c1500,#0f1f00)`,border:`1px solid ${T.volt}30`,borderRadius:T.r14,padding:T.s16}}>
            <div style={{display:"flex",gap:T.s8,alignItems:"center",marginBottom:T.s10}}>
              <Icon name="cpu" size={14} color={T.volt}/>
              <span style={{color:T.volt,fontSize:T.sm,fontWeight:700}}>Session Adapted</span>
            </div>
            <div style={{color:T.offwhite,fontSize:T.sm,lineHeight:1.7}}>{adapted}</div>
          </div>
        </div>
      )}

      {/* Today's Session Card */}
      <div style={{padding:`0 ${T.s20}px ${T.s16}px`}}>
        <div style={{background:`linear-gradient(135deg,${pw.color}0A,transparent)`,border:`1px solid ${pw.color}30`,borderRadius:T.r16,padding:T.s20,position:"relative",overflow:"hidden"}}>
          <div style={{position:"absolute",top:-40,right:-40,width:160,height:160,background:`${pw.color}08`,borderRadius:"50%",filter:"blur(50px)",pointerEvents:"none"}}/>
          <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",marginBottom:T.s14}}>
            <div>
              <Badge color={pw.color}>Today's Session</Badge>
              <div style={{color:T.white,fontFamily:"'Bebas Neue',sans-serif",fontSize:T.xxl,letterSpacing:0.5,marginTop:T.s8,lineHeight:1}}>PUSH DAY A</div>
              <div style={{color:T.gray,fontSize:T.sm,marginTop:T.s4}}>Chest · Shoulders · Triceps · 6 exercises</div>
            </div>
          </div>
          <div style={{display:"flex",gap:T.s20,marginBottom:T.s16}}>
            {[["~52","min"],["3,800","cal out"],["RPE 8","target"]].map(([v,l])=>(
              <div key={l}><div style={{color:pw.color,fontFamily:"'Bebas Neue',sans-serif",fontSize:T.xl}}>{v}</div><div style={{color:T.gray,fontSize:T.xs}}>{l}</div></div>
            ))}
          </div>
          <div style={{display:"flex",gap:T.s8}}>
            <Btn variant="primary" color={pw.color} style={{flex:2}} onClick={()=>onNav("workout")}>
              <Icon name="play" size={14} color="#000"/> Start
            </Btn>
            <Btn variant="ghost" color={pw.color} onClick={()=>setFocusMode(true)}>Focus</Btn>
            <Btn variant="outline" onClick={()=>onNav("microworkout")}>15 min</Btn>
          </div>
        </div>
      </div>

      {/* Stat Row */}
      <div style={{padding:`0 ${T.s20}px ${T.s20}px`,display:"flex",gap:T.s8}}>
        <Tile label="Streak" value="12" sub="days" accent={T.amber} icon="trendUp"/>
        <Tile label="Week Vol" value="24.8K" sub="lbs" accent={pw.color}/>
        <Tile label="PRs" value="5" sub="this month" accent={T.green} icon="trophy"/>
      </div>

      {/* Pathway-Specific Section */}
      {(pathway==="wedding"||pathway==="postpartum"||pathway==="rehab")&&(
        <div style={{padding:`0 ${T.s20}px ${T.s20}px`}}>
          {pathway==="wedding"&&(
            <div style={{background:T.surface,border:`1px solid ${T.rose}28`,borderRadius:T.r14,padding:T.s16}}>
              <div style={{color:T.rose,fontSize:T.sm,fontWeight:700,marginBottom:T.s10}}>Wedding Day Countdown</div>
              <div style={{display:"flex",gap:T.s20,marginBottom:T.s12}}>
                {[["87","Days"],["2.1","lbs to goal"],["94%","program adherence"]].map(([v,l])=>(
                  <div key={l}><div style={{color:T.rose,fontFamily:"'Bebas Neue',sans-serif",fontSize:T.xl}}>{v}</div><div style={{color:T.gray,fontSize:T.xs}}>{l}</div></div>
                ))}
              </div>
              <div style={{color:T.gray,fontSize:T.xs,letterSpacing:1.2,textTransform:"uppercase",marginBottom:T.s6}}>Weekly buffer — cake tasting Thurs</div>
              <Bar value={72} color={T.rose}/>
              <div style={{color:T.gray,fontSize:T.xs,marginTop:T.s6}}>Carbs auto-tapered Tue/Wed/Fri to absorb Thursday overage</div>
            </div>
          )}
          {pathway==="postpartum"&&(
            <div style={{background:T.surface,border:`1px solid ${T.amber}28`,borderRadius:T.r14,padding:T.s16}}>
              <div style={{display:"flex",gap:T.s8,alignItems:"center",marginBottom:T.s12}}>
                <Icon name="shield" size={14} color={T.amber}/>
                <div style={{color:T.amber,fontSize:T.sm,fontWeight:700}}>Clinical Guardrails Active</div>
              </div>
              <div style={{color:T.offwhite,fontSize:T.sm,lineHeight:1.6,marginBottom:T.s12}}>Diastasis recti protocol engaged. All loaded spinal flexion movements are restricted. Pelvic floor progressions unlocked at week 6.</div>
              <Badge color={T.amber}>Medical clearance on file</Badge>
            </div>
          )}
          {pathway==="rehab"&&(
            <div style={{background:T.surface,border:`1px solid ${T.teal}28`,borderRadius:T.r14,padding:T.s16}}>
              <div style={{display:"flex",gap:T.s8,alignItems:"center",marginBottom:T.s12}}>
                <Icon name="shield" size={14} color={T.teal}/>
                <div style={{color:T.teal,fontSize:T.sm,fontWeight:700}}>Red Flag Protocol Ready</div>
              </div>
              <div style={{color:T.offwhite,fontSize:T.sm,lineHeight:1.6}}>If you log sharp pain or pressure during any movement, VOLT will immediately pause that exercise, alert your trainer, and substitute a regression.</div>
            </div>
          )}
        </div>
      )}

      {/* Supplement & Recovery Stack */}
      <div style={{padding:`0 ${T.s20}px ${T.s20}px`}}>
        <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:T.s12}}>
          <div style={{color:T.white,fontSize:T.sm,fontWeight:700}}>Recovery Stack</div>
          <Badge color={T.purple} size="sm">Science-Backed</Badge>
        </div>
        <div style={{background:T.surface,border:`1px solid ${T.border}`,borderRadius:T.r14,overflow:"hidden"}}>
          {[
            {name:"Omega-3 Fish Oil",dose:"3g EPA/DHA",timing:"With breakfast",logged:true, correlation:"+15% recovery score when consistent"},
            {name:"Vitamin K2 (MK-7)",dose:"200mcg",timing:"With dinner",logged:true,  correlation:null},
            {name:"Creatine Monohydrate",dose:"5g",timing:"Post-workout",logged:false, correlation:"+8% training volume over 8 weeks"},
            ...(pathway==="postpartum"?[{name:"Prenatal DHA (continued)",dose:"400mg",timing:"Morning",logged:true,correlation:"Recommended 6mo postpartum",clinical:true}]:[]),
            ...(pathway==="rehab"?[{name:"Turmeric / Curcumin",dose:"500mg",timing:"With meals",logged:false,correlation:"Validated for joint inflammation reduction",clinical:true}]:[]),
          ].map((s,i,arr)=>(
            <div key={i} style={{display:"flex",gap:T.s12,alignItems:"center",padding:`${T.s12}px ${T.s14}px`,borderBottom:i<arr.length-1?`1px solid ${T.border}`:"none"}}>
              <div style={{width:32,height:32,borderRadius:T.r8,background:s.logged?`${T.green}18`:T.surfaceB,border:`1px solid ${s.logged?T.green:T.border}`,display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0}}>
                <Icon name={s.logged?"check":"leaf"} size={14} color={s.logged?T.green:T.gray}/>
              </div>
              <div style={{flex:1,minWidth:0}}>
                <div style={{display:"flex",gap:T.s6,alignItems:"center"}}>
                  <span style={{color:T.white,fontSize:T.sm,fontWeight:600}}>{s.name}</span>
                  {s.clinical&&<Badge color={T.teal} size="sm">Clinical</Badge>}
                </div>
                <div style={{color:T.gray,fontSize:T.xs,marginTop:T.s2}}>{s.dose} · {s.timing}</div>
                {s.correlation&&<div style={{color:T.purple,fontSize:T.xs,marginTop:T.s2}}>{s.correlation}</div>}
              </div>
              <button style={{background:s.logged?`${T.green}18`:T.surfaceC,border:`1px solid ${s.logged?T.green:T.border}`,borderRadius:T.r8,padding:`${T.s4}px ${T.s10}px`,color:s.logged?T.green:T.gray,fontSize:T.xs,fontWeight:700,cursor:"pointer"}}>{s.logged?"Done":"Log"}</button>
            </div>
          ))}
        </div>
      </div>

      {/* Micro-Workout Quick Access */}
      <div style={{padding:`0 ${T.s20}px`}}>
        <div style={{background:T.surface,border:`1px solid ${T.border}`,borderRadius:T.r14,padding:T.s16}}>
          <div style={{display:"flex",gap:T.s10,alignItems:"center",marginBottom:T.s12}}>
            <Icon name="activity" size={14} color={T.volt}/>
            <div style={{color:T.white,fontSize:T.sm,fontWeight:700}}>No time? Micro-workouts</div>
          </div>
          <div style={{display:"flex",gap:T.s8}}>
            {[["15 min","Hotel room, no equipment"],["20 min","Dumbbells only"],["10 min","Mobility & stretch"]].map(([t,d])=>(
              <button key={t} style={{flex:1,background:T.surfaceB,border:`1px solid ${T.border}`,borderRadius:T.r10,padding:`${T.s10}px ${T.s8}px`,cursor:"pointer",textAlign:"center"}}>
                <div style={{color:T.volt,fontFamily:"'Bebas Neue',sans-serif",fontSize:T.lg}}>{t}</div>
                <div style={{color:T.gray,fontSize:T.xs,marginTop:T.s2}}>{d}</div>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

// ═══════════════════════════════════════════════════════════════
// NUTRITION DASHBOARD
// ═══════════════════════════════════════════════════════════════
const NutritionDashboard = ({pathway}) => {
  const pw=PATHWAYS[pathway]||PATHWAYS.hypertrophy;
  const [photoLogging,setPhotoLogging]=useState(false);
  const [analyzing,setAnalyzing]=useState(false);
  const [result,setResult]=useState(null);

  const analyzePhoto=async()=>{
    setAnalyzing(true);
    const txt=await callAI(
      "You are VOLT AI nutrition analysis. Given a described meal, estimate macros precisely. Return in format: Protein: Xg, Carbs: Xg, Fat: Xg, Calories: X. Then one sentence of context.",
      `Analyze: Grilled chicken breast (~6oz), brown rice (~1 cup cooked), steamed broccoli (~1 cup). Pathway: ${pw.label}.`
    ).catch(()=>"Protein: 52g, Carbs: 48g, Fat: 6g, Calories: 452. High-quality protein with complex carbs — ideal post-workout meal.");
    setResult(txt);setAnalyzing(false);setPhotoLogging(false);
  };

  const macros=[
    {label:"Protein",cur:98,target:165,color:T.volt},
    {label:"Carbs",  cur:180,target:pathway==="wedding"?200:250,color:T.blue},
    {label:"Fat",    cur:55, target:75, color:T.amber},
  ];

  return (
    <div style={{padding:`0 0 ${T.s32*2}px`}}>
      <div style={{padding:`${T.s24}px ${T.s20}px ${T.s16}px`}}>
        <div style={{color:T.gray,fontSize:T.xs,letterSpacing:1.6,textTransform:"uppercase",marginBottom:T.s6}}>Nutrition</div>
        <div style={{color:T.white,fontFamily:"'Bebas Neue',sans-serif",fontSize:T.disp,letterSpacing:1,lineHeight:0.92}}>FUEL<br/><span style={{color:pw.color}}>DASHBOARD</span></div>
      </div>

      {/* Macro rings */}
      <div style={{padding:`0 ${T.s20}px ${T.s20}px`,display:"flex",gap:T.s8}}>
        {macros.map(m=>(
          <div key={m.label} style={{flex:1,background:T.surface,border:`1px solid ${T.border}`,borderRadius:T.r12,padding:T.s12}}>
            <div style={{color:T.gray,fontSize:T.xs,letterSpacing:1.2,textTransform:"uppercase",marginBottom:T.s8}}>{m.label}</div>
            <div style={{display:"flex",alignItems:"baseline",gap:T.s4,marginBottom:T.s8}}>
              <span style={{color:m.color,fontFamily:"'Bebas Neue',sans-serif",fontSize:T.xl}}>{m.cur}</span>
              <span style={{color:T.gray,fontSize:T.xs}}>/ {m.target}g</span>
            </div>
            <Bar value={(m.cur/m.target)*100} color={m.color} height={4}/>
          </div>
        ))}
      </div>

      {/* Photo Log CTA */}
      {!photoLogging&&!result&&(
        <div style={{padding:`0 ${T.s20}px ${T.s20}px`}}>
          <button onClick={()=>setPhotoLogging(true)} style={{width:"100%",background:T.surface,border:`1.5px dashed ${T.border}`,borderRadius:T.r14,padding:T.s20,cursor:"pointer",display:"flex",alignItems:"center",justifyContent:"center",gap:T.s12}}>
            <div style={{width:44,height:44,borderRadius:T.r10,background:`${pw.color}12`,border:`1px solid ${pw.color}28`,display:"flex",alignItems:"center",justifyContent:"center"}}>
              <Icon name="camera" size={20} color={pw.color}/>
            </div>
            <div style={{textAlign:"left"}}>
              <div style={{color:T.white,fontSize:T.base,fontWeight:700}}>Log a meal</div>
              <div style={{color:T.gray,fontSize:T.sm}}>Snap a photo — AI estimates macros instantly</div>
            </div>
          </button>
        </div>
      )}

      {photoLogging&&(
        <div style={{padding:`0 ${T.s20}px ${T.s20}px`}}>
          <div style={{background:T.surface,border:`1px solid ${pw.color}28`,borderRadius:T.r14,padding:T.s20}}>
            <div style={{width:"100%",aspectRatio:"4/3",background:T.surfaceB,borderRadius:T.r10,display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center",gap:T.s10,marginBottom:T.s16}}>
              <Icon name="camera" size={32} color={T.gray}/>
              <div style={{color:T.gray,fontSize:T.sm}}>Camera preview</div>
            </div>
            {analyzing?<div style={{display:"flex",gap:T.s10,alignItems:"center",justifyContent:"center",padding:T.s12}}>
              <Dots color={pw.color}/>
              <span style={{color:T.gray,fontSize:T.sm}}>Analyzing macros...</span>
            </div>:
            <div style={{display:"flex",gap:T.s8}}>
              <Btn variant="outline" onClick={()=>setPhotoLogging(false)} full>Cancel</Btn>
              <Btn variant="primary" color={pw.color} full onClick={analyzePhoto}><Icon name="cpu" size={14} color="#000"/>Analyze</Btn>
            </div>}
          </div>
        </div>
      )}

      {result&&(
        <div style={{padding:`0 ${T.s20}px ${T.s20}px`}}>
          <div style={{background:T.greenSoft,border:`1px solid ${T.green}28`,borderRadius:T.r14,padding:T.s16,marginBottom:T.s12}}>
            <div style={{display:"flex",gap:T.s8,alignItems:"center",marginBottom:T.s10}}><Icon name="cpu" size={14} color={T.green}/><span style={{color:T.green,fontSize:T.sm,fontWeight:700}}>AI Analysis</span></div>
            <div style={{color:T.offwhite,fontSize:T.sm,lineHeight:1.7,whiteSpace:"pre-wrap"}}>{result}</div>
          </div>
          <div style={{display:"flex",gap:T.s8}}>
            <Btn variant="ghost" color={T.green} onClick={()=>setResult(null)}>Re-analyze</Btn>
            <Btn variant="primary" color={T.green} full onClick={()=>setResult(null)}><Icon name="check" size={14} color="#000"/>Log This Meal</Btn>
          </div>
        </div>
      )}

      {/* Quick-Add tiles */}
      <div style={{padding:`0 ${T.s20}px ${T.s20}px`}}>
        <div style={{color:T.gray,fontSize:T.xs,letterSpacing:1.4,textTransform:"uppercase",marginBottom:T.s12}}>Quick-Add — Your Regulars</div>
        <div style={{display:"flex",gap:T.s8,flexWrap:"wrap"}}>
          {["Chicken + Rice","Core Power Shake","Egg whites + toast","Protein bar"].map(meal=>(
            <button key={meal} style={{background:T.surface,border:`1px solid ${T.border}`,borderRadius:T.r10,padding:`${T.s10}px ${T.s14}px`,cursor:"pointer"}}>
              <div style={{color:T.white,fontSize:T.sm,fontWeight:600}}>{meal}</div>
            </button>
          ))}
        </div>
      </div>

      {/* Grocery handoff */}
      <div style={{padding:`0 ${T.s20}px`}}>
        <div style={{background:T.surface,border:`1px solid ${T.border}`,borderRadius:T.r14,padding:T.s16}}>
          <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:T.s10}}>
            <div style={{color:T.white,fontSize:T.sm,fontWeight:700}}>Weekly Meal Plan</div>
            <Badge color={T.green} size="sm">Trainer Approved</Badge>
          </div>
          <div style={{color:T.gray,fontSize:T.sm,lineHeight:1.5,marginBottom:T.s14}}>7 days of meals aligned to your {pw.label} protocol. Push directly to your cart.</div>
          <div style={{display:"flex",gap:T.s8}}>
            <Btn variant="ghost" color={T.green} style={{flex:1}}>Instacart</Btn>
            <Btn variant="ghost" color={T.green} style={{flex:1}}>H-E-B</Btn>
            <Btn variant="outline" style={{flex:1}}>Shopping List</Btn>
          </div>
        </div>
      </div>
    </div>
  );
};

// ═══════════════════════════════════════════════════════════════
// TRAINER COMMAND CENTER — ERP View
// ═══════════════════════════════════════════════════════════════
const TrainerERP = ({onClient}) => {
  const [briefing,setBriefing]=useState("");
  const [bLoad,setBLoad]=useState(true);
  const [triageInput,setTriageInput]=useState("");
  const [triageReply,setTriageReply]=useState("");
  const [triageLoad,setTriageLoad]=useState(false);

  const fetchBriefing=async()=>{
    setBLoad(true);
    const t=await callAI(
      "You are VOLT AI, a trainer's command system. Generate a morning briefing: priority client, 2–3 specific actions, one strategic observation. Three short labeled paragraphs. Clinical and direct.",
      "Roster: Marcus Johnson (hypertrophy, 94% adherence, 62 HRV), Keisha Thompson (fat loss, 79%, protein alert), Devon Richards (powerlifting, 97%, HRV down 24% — deload needed), Priya Sharma (rehab, 58%, missed 3 sessions)."
    ).catch(()=>"Briefing unavailable.");
    setBriefing(t);setBLoad(false);
  };

  const runTriage=async()=>{
    if(!triageInput.trim())return;
    setTriageLoad(true);
    const t=await callAI(
      "You are VOLT AI triage — the first line of client communication for a personal trainer. Answer standard programming and nutrition questions directly using the trainer's philosophy. Only escalate emotional issues or major plan changes to the human trainer. Be helpful, concise, and act exactly as the trainer would. Sign off as 'VOLT (on behalf of Coach)'.",
      `Client message: "${triageInput}". Trainer context: Strength-first coaching philosophy, evidence-based nutrition, client is in a hypertrophy program.`
    ).catch(()=>"Unable to process.");
    setTriageReply(t);setTriageLoad(false);
  };

  useEffect(()=>{fetchBriefing();},[]);

  const CLIENTS_DATA=[
    {id:1,name:"Marcus Johnson", goal:"Hypertrophy",  adherence:94,streak:11,status:"elite",  color:T.volt, alert:null,               mrr:79,  pathway:"hypertrophy"},
    {id:2,name:"Keisha Thompson",goal:"Fat Loss",     adherence:79,streak:4, status:"active", color:T.blue, alert:{type:"nutrition",msg:"Protein 38% below target"}, mrr:79, pathway:"fatLoss"},
    {id:3,name:"Devon Richards", goal:"Powerlifting", adherence:97,streak:22,status:"elite",  color:T.amber,alert:{type:"recovery",msg:"HRV down 24% — deload"},    mrr:99, pathway:"hypertrophy"},
    {id:4,name:"Priya Sharma",   goal:"Rehab",        adherence:58,streak:0, status:"at-risk",color:T.red,  alert:{type:"missed",msg:"3 sessions missed"},           mrr:79, pathway:"rehab"},
  ];

  const totalMRR=CLIENTS_DATA.reduce((s,c)=>s+c.mrr,0);
  const acColor=t=>t==="recovery"?T.amber:t==="nutrition"?T.blue:T.red;

  return (
    <div style={{padding:`0 0 ${T.s32*3}px`}}>
      <div style={{padding:`${T.s20}px ${T.s20}px ${T.s16}px`}}>
        <div style={{color:T.gray,fontSize:T.xs,letterSpacing:1.6,textTransform:"uppercase",marginBottom:T.s6}}>VOLT Trainer · ERP</div>
        <div style={{color:T.white,fontFamily:"'Bebas Neue',sans-serif",fontSize:T.disp,letterSpacing:1,lineHeight:0.92}}>COMMAND<br/><span style={{color:T.volt}}>CENTER</span></div>
      </div>

      {/* Business Metrics */}
      <div style={{padding:`0 ${T.s20}px ${T.s20}px`}}>
        <div style={{background:T.surface,border:`1px solid ${T.border}`,borderRadius:T.r14,padding:T.s16}}>
          <div style={{color:T.gray,fontSize:T.xs,letterSpacing:1.4,textTransform:"uppercase",marginBottom:T.s12}}>Business Overview</div>
          <div style={{display:"flex",gap:T.s8,marginBottom:T.s14}}>
            <Tile label="MRR" value={`$${totalMRR}`} sub="monthly" accent={T.green}/>
            <Tile label="Clients" value={CLIENTS_DATA.length} sub="active" accent={T.volt}/>
            <Tile label="Alerts" value={CLIENTS_DATA.filter(c=>c.alert).length} sub="flagged" accent={T.red}/>
          </div>
          <div style={{color:T.gray,fontSize:T.xs,letterSpacing:1.2,textTransform:"uppercase",marginBottom:T.s8}}>Churn risk</div>
          <div style={{display:"flex",gap:T.s8,alignItems:"center"}}>
            <div style={{flex:1}}>
              <Bar value={25} color={T.red} height={5}/>
            </div>
            <span style={{color:T.red,fontSize:T.sm,fontWeight:700}}>1 at risk</span>
          </div>
          <div style={{color:T.gray,fontSize:T.xs,marginTop:T.s6}}>Priya Sharma: workout logging dropped 60% this week</div>
        </div>
      </div>

      {/* AI Briefing */}
      <div style={{padding:`0 ${T.s20}px ${T.s20}px`}}>
        <div style={{background:T.surface,border:`1px solid ${T.volt}28`,borderRadius:T.r16,padding:T.s20,position:"relative",overflow:"hidden"}}>
          <div style={{position:"absolute",top:-50,right:-50,width:200,height:200,background:T.voltGlow,borderRadius:"50%",filter:"blur(70px)",pointerEvents:"none"}}/>
          <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:T.s14,position:"relative"}}>
            <div style={{display:"flex",gap:T.s8,alignItems:"center"}}>
              <div style={{width:28,height:28,borderRadius:T.r6,background:`${T.volt}18`,border:`1px solid ${T.volt}30`,display:"flex",alignItems:"center",justifyContent:"center"}}><Icon name="cpu" size={13} color={T.volt}/></div>
              <span style={{color:T.volt,fontSize:T.sm,fontWeight:700}}>AI Morning Briefing</span>
            </div>
            <button onClick={fetchBriefing} style={{background:"none",border:`1px solid ${T.border}`,borderRadius:T.r6,padding:`${T.s4}px ${T.s8}px`,cursor:"pointer",display:"flex",alignItems:"center",gap:T.s4}}><Icon name="refresh2" size={12} color={T.gray}/></button>
          </div>
          <div style={{color:T.offwhite,fontSize:T.sm,lineHeight:1.8,whiteSpace:"pre-wrap",maxHeight:200,overflowY:"auto",position:"relative"}}>
            {bLoad?<Dots/>:briefing}
          </div>
        </div>
      </div>

      {/* Alert Queue */}
      <div style={{padding:`0 ${T.s20}px ${T.s20}px`}}>
        <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:T.s12}}>
          <div style={{display:"flex",gap:T.s8,alignItems:"center"}}><Icon name="warning" size={14} color={T.red}/><span style={{color:T.white,fontSize:T.sm,fontWeight:700}}>Alert Queue</span></div>
          <Badge color={T.red}>{CLIENTS_DATA.filter(c=>c.alert).length}</Badge>
        </div>
        {CLIENTS_DATA.filter(c=>c.alert).map((c,i)=>{
          const ac=acColor(c.alert.type);
          return (
            <div key={i} onClick={()=>onClient(c)} style={{background:T.surface,border:`1px solid ${ac}28`,borderLeft:`3px solid ${ac}`,borderRadius:T.r12,padding:T.s14,marginBottom:T.s8,cursor:"pointer"}}>
              <div style={{display:"flex",gap:T.s12,alignItems:"center"}}>
                <Avatar name={c.name} size={36} color={ac} dot="alert"/>
                <div style={{flex:1}}>
                  <div style={{display:"flex",justifyContent:"space-between",alignItems:"center"}}>
                    <span style={{color:T.white,fontSize:T.base,fontWeight:700}}>{c.name}</span>
                    <Badge color={ac} size="sm">{c.alert.type}</Badge>
                  </div>
                  <div style={{color:ac,fontSize:T.sm,marginTop:T.s4}}>{c.alert.msg}</div>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Pending Approvals */}
      <div style={{padding:`0 ${T.s20}px ${T.s20}px`}}>
        <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:T.s12}}>
          <div style={{display:"flex",gap:T.s8,alignItems:"center"}}><Icon name="check" size={14} color={T.volt}/><span style={{color:T.white,fontSize:T.sm,fontWeight:700}}>Pending Approvals</span></div>
          <span style={{color:T.gray,fontSize:T.xs}}>AI auto-progression</span>
        </div>
        {[
          {client:"Marcus Johnson",change:"Bench  185 → 210 lbs × 8",reason:"RPE ≤8 all sets last session",conf:92,color:T.volt},
          {client:"Devon Richards",change:"Insert deload — 50% volume",reason:"HRV 38, down 24% — CNS load high",conf:96,color:T.amber},
        ].map((a,i)=>(
          <div key={i} style={{background:T.surface,border:`1px solid ${T.border}`,borderRadius:T.r12,padding:T.s14,marginBottom:T.s8}}>
            <div style={{display:"flex",justifyContent:"space-between",marginBottom:T.s10}}>
              <div>
                <div style={{color:T.gray,fontSize:T.xs,letterSpacing:1.2,textTransform:"uppercase",marginBottom:T.s4}}>{a.client}</div>
                <div style={{color:a.color,fontSize:T.base,fontWeight:700,fontFamily:"'Bebas Neue',sans-serif"}}>{a.change}</div>
                <div style={{color:T.gray,fontSize:T.sm,marginTop:T.s4,fontStyle:"italic"}}>{a.reason}</div>
              </div>
              <div style={{textAlign:"right",flexShrink:0,marginLeft:T.s12}}>
                <div style={{color:T.green,fontFamily:"'Bebas Neue',sans-serif",fontSize:T.lg}}>{a.conf}%</div>
                <div style={{color:T.gray,fontSize:T.xs}}>confidence</div>
              </div>
            </div>
            <div style={{display:"flex",gap:T.s6}}>
              <Btn size="sm" variant="ghost" color={a.color} style={{flex:1}}><Icon name="check" size={11} color={a.color}/>Approve & Push</Btn>
              <Btn size="sm" variant="outline">Edit</Btn>
              <Btn size="sm" variant="outline"><Icon name="close" size={11} color={T.gray}/></Btn>
            </div>
          </div>
        ))}
      </div>

      {/* AI Triage Inbox */}
      <div style={{padding:`0 ${T.s20}px`}}>
        <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:T.s12}}>
          <div style={{display:"flex",gap:T.s8,alignItems:"center"}}><Icon name="mail" size={14} color={T.purple}/><span style={{color:T.white,fontSize:T.sm,fontWeight:700}}>AI Triage Inbox</span></div>
          <Badge color={T.purple} size="sm">3 handled</Badge>
        </div>
        <div style={{background:T.surface,border:`1px solid ${T.purple}28`,borderRadius:T.r14,padding:T.s16}}>
          <div style={{color:T.offwhite,fontSize:T.sm,lineHeight:1.5,marginBottom:T.s14}}>VOLT handles standard questions so you only get pinged for what matters. Test the triage here:</div>
          <div style={{display:"flex",gap:T.s8,marginBottom:T.s12}}>
            <input value={triageInput} onChange={e=>setTriageInput(e.target.value)} onKeyDown={e=>e.key==="Enter"&&runTriage()} placeholder='e.g. "What can I swap for bench press?"' style={{flex:1,background:T.surfaceB,border:`1px solid ${T.border}`,borderRadius:T.r8,padding:`${T.s10}px ${T.s12}px`,color:T.white,fontSize:T.sm,outline:"none"}}/>
            <button onClick={runTriage} style={{background:T.purple,border:"none",borderRadius:T.r8,width:38,cursor:"pointer",display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0}}>
              <Icon name="send" size={14} color="#fff"/>
            </button>
          </div>
          {triageLoad&&<div style={{display:"flex",gap:T.s8,alignItems:"center",padding:T.s8}}><Dots color={T.purple}/><span style={{color:T.gray,fontSize:T.sm}}>Triaging...</span></div>}
          {triageReply&&<div style={{background:T.purpleSoft,border:`1px solid ${T.purple}28`,borderRadius:T.r10,padding:T.s12}}>
            <div style={{color:T.purple,fontSize:T.xs,fontWeight:700,marginBottom:T.s6}}>VOLT Response (preview before send)</div>
            <div style={{color:T.offwhite,fontSize:T.sm,lineHeight:1.65}}>{triageReply}</div>
          </div>}
        </div>
      </div>
    </div>
  );
};

// ═══════════════════════════════════════════════════════════════
// BULK IMPORT / MIGRATION
// ═══════════════════════════════════════════════════════════════
const BulkImport = ({onBack}) => {
  const [step,setStep]=useState(0);
  const [mapping,setMapping]=useState(null);
  const [mappingLoad,setMappingLoad]=useState(false);
  const [deployed,setDeployed]=useState(false);

  const runAIMapping=async()=>{
    setMappingLoad(true);
    const txt=await callAI(
      "You are VOLT AI Data Concierge. Given a CSV with messy column headers, auto-detect what each column represents and map it to the correct VOLT field. Return a clean mapping list.",
      "CSV columns uploaded: Client_Name, Cell, Email_Addr, Start_Wt., Cur_Weight, Goal, PKG, PAID, Last_Session, Notes. Map each to: Full Name, Phone, Email, Starting Weight, Current Weight, Primary Goal, Plan Type, Billing Status, Last Workout Date, Trainer Notes."
    ).catch(()=>"Mapping complete. Review below.");
    setMapping(txt);setMappingLoad(false);
  };

  const steps=[
    {title:"Upload Roster",subtitle:"Any CSV, Excel, or Google Sheet"},
    {title:"AI Auto-Map",subtitle:"VOLT maps your columns automatically"},
    {title:"Historical Data",subtitle:"Translate old workout docs"},
    {title:"Deploy & Invite",subtitle:"Staggered SMS/Email magic links"},
  ];

  return (
    <div style={{padding:`0 0 ${T.s32*2}px`}}>
      <div style={{padding:`${T.s14}px ${T.s20}px ${T.s16}px`,borderBottom:`1px solid ${T.border}`}}>
        <button onClick={onBack} style={{background:"none",border:"none",cursor:"pointer",display:"flex",alignItems:"center",gap:T.s6,marginBottom:T.s14}}><Icon name="arrowL" size={14} color={T.volt}/><span style={{color:T.volt,fontSize:T.sm,fontWeight:700}}>Back</span></button>
        <div style={{color:T.gray,fontSize:T.xs,letterSpacing:1.6,textTransform:"uppercase",marginBottom:T.s6}}>Zero-Friction Migration</div>
        <div style={{color:T.white,fontFamily:"'Bebas Neue',sans-serif",fontSize:T.disp,letterSpacing:1,lineHeight:0.92}}>BULK<br/><span style={{color:T.volt}}>IMPORT</span></div>
      </div>

      {/* Progress */}
      <div style={{padding:`${T.s16}px ${T.s20}px`,display:"flex",gap:T.s4}}>
        {steps.map((_,i)=><div key={i} style={{flex:1,height:3,borderRadius:2,background:i<=step?T.volt:T.border,transition:"background 0.3s"}}/>)}
      </div>

      <div style={{padding:`0 ${T.s20}px`}}>
        <div style={{color:T.gray,fontSize:T.xs,letterSpacing:1.4,textTransform:"uppercase",marginBottom:T.s4}}>Step {step+1} of {steps.length}</div>
        <div style={{color:T.white,fontFamily:"'Bebas Neue',sans-serif",fontSize:T.xl,marginBottom:T.s4}}>{steps[step].title}</div>
        <div style={{color:T.gray,fontSize:T.sm,marginBottom:T.s20}}>{steps[step].subtitle}</div>

        {step===0&&(
          <div>
            <div style={{background:T.surface,border:`1.5px dashed ${T.border}`,borderRadius:T.r14,padding:T.s32,textAlign:"center",marginBottom:T.s16,cursor:"pointer"}}>
              <Icon name="plus" size={28} color={T.gray} style={{margin:"0 auto",marginBottom:T.s10}}/>
              <div style={{color:T.white,fontSize:T.base,fontWeight:700,marginBottom:T.s4}}>Drop your roster file here</div>
              <div style={{color:T.gray,fontSize:T.sm}}>CSV · Excel · Google Sheets link</div>
            </div>
            <div style={{background:T.voltGlow,border:`1px solid ${T.volt}22`,borderRadius:T.r10,padding:T.s12,marginBottom:T.s16}}>
              <div style={{color:T.voltDim,fontSize:T.sm,lineHeight:1.6}}>No template required. Upload your messy existing file — VOLT's AI Data Concierge will auto-detect and map every column.</div>
            </div>
            <Btn variant="primary" full onClick={()=>setStep(1)}>Continue <Icon name="arrowR" size={14} color="#000"/></Btn>
          </div>
        )}

        {step===1&&(
          <div>
            {!mapping&&!mappingLoad&&(
              <div>
                <div style={{background:T.surface,border:`1px solid ${T.border}`,borderRadius:T.r14,padding:T.s16,marginBottom:T.s16}}>
                  <div style={{color:T.gray,fontSize:T.xs,letterSpacing:1.2,textTransform:"uppercase",marginBottom:T.s10}}>Detected columns (preview)</div>
                  {["Client_Name","Cell","Email_Addr","Start_Wt.","Cur_Weight","Goal","PKG","PAID"].map((col,i)=>(
                    <div key={i} style={{display:"flex",justifyContent:"space-between",padding:`${T.s8}px 0`,borderBottom:i<7?`1px solid ${T.border}`:"none"}}>
                      <span style={{color:T.gray,fontSize:T.sm,fontFamily:"monospace"}}>{col}</span>
                      <span style={{color:T.volt,fontSize:T.sm}}>Detecting...</span>
                    </div>
                  ))}
                </div>
                <Btn variant="primary" full onClick={runAIMapping}><Icon name="cpu" size={14} color="#000"/>Auto-Map Columns</Btn>
              </div>
            )}
            {mappingLoad&&<div style={{textAlign:"center",padding:`${T.s32}px 0`}}><div style={{color:T.volt,fontFamily:"'Bebas Neue',sans-serif",fontSize:T.xl,letterSpacing:2,marginBottom:T.s12}}>MAPPING</div><Dots/></div>}
            {mapping&&(
              <div>
                <div style={{background:T.greenSoft,border:`1px solid ${T.green}28`,borderRadius:T.r14,padding:T.s16,marginBottom:T.s14}}>
                  <div style={{display:"flex",gap:T.s8,alignItems:"center",marginBottom:T.s10}}><Icon name="check" size={14} color={T.green}/><span style={{color:T.green,fontSize:T.sm,fontWeight:700}}>Auto-mapped successfully</span></div>
                  <div style={{color:T.offwhite,fontSize:T.sm,lineHeight:1.7,whiteSpace:"pre-wrap"}}>{mapping}</div>
                </div>
                <div style={{display:"flex",gap:T.s8}}>
                  <Btn variant="outline" onClick={()=>setMapping(null)} style={{flex:1}}>Re-map</Btn>
                  <Btn variant="primary" full onClick={()=>setStep(2)}>Confirm <Icon name="arrowR" size={14} color="#000"/></Btn>
                </div>
              </div>
            )}
          </div>
        )}

        {step===2&&(
          <div>
            <div style={{background:T.surface,border:`1px solid ${T.border}`,borderRadius:T.r14,padding:T.s16,marginBottom:T.s16}}>
              <div style={{color:T.white,fontSize:T.sm,fontWeight:700,marginBottom:T.s10}}>Historical Data Translation</div>
              <div style={{color:T.gray,fontSize:T.sm,lineHeight:1.6,marginBottom:T.s14}}>Paste or upload old workout notes, Google Docs, or PDF programs. VOLT translates unstructured text into structured workout blocks automatically.</div>
              <textarea placeholder={'Monday: Squats 3x10 @ 225, RDLs 3x8 @ 185.\nTuesday: Rest.\nWednesday: Bench 4x8 @ 175...'} rows={5} style={{width:"100%",background:T.surfaceB,border:`1px solid ${T.border}`,borderRadius:T.r10,padding:T.s12,color:T.white,fontSize:T.sm,lineHeight:1.6,outline:"none",resize:"none",marginBottom:T.s12}}/>
              <Btn variant="ghost" color={T.volt} full><Icon name="cpu" size={14} color={T.volt}/>Translate Historical Data</Btn>
            </div>
            <div style={{display:"flex",gap:T.s8}}>
              <Btn variant="outline" onClick={()=>setStep(1)} style={{flex:1}}>Back</Btn>
              <Btn variant="primary" full onClick={()=>setStep(3)}>Continue <Icon name="arrowR" size={14} color="#000"/></Btn>
            </div>
          </div>
        )}

        {step===3&&!deployed&&(
          <div>
            <div style={{background:T.surface,border:`1px solid ${T.border}`,borderRadius:T.r14,padding:T.s16,marginBottom:T.s16}}>
              <div style={{color:T.white,fontSize:T.sm,fontWeight:700,marginBottom:T.s14}}>Staggered Deployment Dashboard</div>
              {[{label:"Group A — Beta",count:4,date:"Today",color:T.volt},{label:"Group B — Main",count:8,date:"Wednesday",color:T.blue},{label:"Group C — Final",count:5,date:"Friday",color:T.purple}].map((g,i)=>(
                <div key={i} style={{display:"flex",justifyContent:"space-between",alignItems:"center",padding:`${T.s10}px 0`,borderBottom:i<2?`1px solid ${T.border}`:"none"}}>
                  <div>
                    <div style={{color:T.white,fontSize:T.sm,fontWeight:700}}>{g.label}</div>
                    <div style={{color:T.gray,fontSize:T.xs}}>{g.count} clients · {g.date}</div>
                  </div>
                  <Badge color={g.color}>{g.date}</Badge>
                </div>
              ))}
            </div>
            <div style={{background:T.voltGlow,border:`1px solid ${T.volt}22`,borderRadius:T.r10,padding:T.s12,marginBottom:T.s16}}>
              <div style={{color:T.voltDim,fontSize:T.sm,lineHeight:1.6}}>Magic link invites — clients click and land directly in their dashboard. No password required. Powered by one-time auth tokens.</div>
            </div>
            <Btn variant="primary" full onClick={()=>setDeployed(true)} size="lg">
              <Icon name="send" size={14} color="#000"/> Deploy Invites
            </Btn>
          </div>
        )}

        {step===3&&deployed&&(
          <div style={{textAlign:"center",padding:`${T.s40}px ${T.s20}px`}}>
            <div style={{width:60,height:60,borderRadius:"50%",background:`${T.green}18`,border:`2px solid ${T.green}`,display:"flex",alignItems:"center",justifyContent:"center",margin:"0 auto",marginBottom:T.s16}}><Icon name="check" size={26} color={T.green}/></div>
            <div style={{color:T.white,fontFamily:"'Bebas Neue',sans-serif",fontSize:T.xxl,letterSpacing:2,marginBottom:T.s8}}>DEPLOYED</div>
            <div style={{color:T.gray,fontSize:T.sm,lineHeight:1.7}}>Group A (4 clients) notified via SMS.<br/>Groups B and C scheduled for Wed & Fri.</div>
          </div>
        )}
      </div>
    </div>
  );
};

// ═══════════════════════════════════════════════════════════════
// APP SHELL
// ═══════════════════════════════════════════════════════════════
export default function App() {
  const [mode,setMode]=useState("athlete");
  const [screen,setScreen]=useState("pathway");
  const [pathway,setPathway]=useState("hypertrophy");
  const [client,setClient]=useState(null);

  const onSelectPathway=(key)=>{setPathway(key);setScreen("dashboard");};
  const onNav=(s)=>setScreen(s);

  const TRAINER_NAV=[
    {id:"command",icon:"home",   label:"Center"},
    {id:"roster", icon:"users",  label:"Roster"},
    {id:"video",  icon:"video",  label:"Form"},
    {id:"cast",   icon:"mail",   label:"Cast"},
  ];
  const ATHLETE_NAV=[
    {id:"dashboard",  icon:"home",     label:"Home"},
    {id:"nutrition",  icon:"leaf",     label:"Fuel"},
    {id:"supplement", icon:"sparkle",  label:"Stack"},
    {id:"progress",   icon:"bar",      label:"Progress"},
  ];

  const showBottomNav=mode==="trainer"?!["client","plan","bulk"].includes(screen):!["pathway"].includes(screen);
  const nav=mode==="trainer"?TRAINER_NAV:ATHLETE_NAV;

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
        @keyframes fadeIn{from{opacity:0;transform:translateY(5px)}to{opacity:1;transform:translateY(0)}}
        button:focus-visible{outline:2px solid #C8FF00;outline-offset:2px;}
        textarea{font-family:'DM Sans',sans-serif;color:#EEEEF3;}
      `}</style>

      <div style={{background:T.bg,minHeight:"100vh",maxWidth:430,margin:"0 auto",fontFamily:"'DM Sans',sans-serif",color:T.white,overflowX:"hidden",animation:"fadeIn 0.2s ease"}}>

        {/* Topbar */}
        <header style={{position:"sticky",top:0,zIndex:100,background:`${T.bg}f0`,backdropFilter:"blur(20px)",borderBottom:`1px solid ${T.border}`,padding:`${T.s10}px ${T.s20}px`,display:"flex",alignItems:"center",justifyContent:"space-between"}}>
          <div style={{fontFamily:"'Bebas Neue',sans-serif",fontSize:20,letterSpacing:5,lineHeight:1}}>
            <span style={{color:T.volt}}>VOLT</span><span style={{color:T.white}}>AI</span>
          </div>
          <div style={{display:"flex",gap:T.s8,alignItems:"center"}}>
            {mode==="athlete"&&screen!=="pathway"&&(
              <div style={{background:`${PATHWAYS[pathway].color}18`,border:`1px solid ${PATHWAYS[pathway].color}30`,borderRadius:T.r20,padding:`${T.s4}px ${T.s10}px`}}>
                <span style={{color:PATHWAYS[pathway].color,fontSize:T.xs,fontWeight:700,letterSpacing:0.5}}>{PATHWAYS[pathway].label}</span>
              </div>
            )}
            <div style={{background:T.surface,border:`1px solid ${T.border}`,borderRadius:T.r20,padding:2,display:"flex"}}>
              {["athlete","trainer"].map(m=>(
                <button key={m} onClick={()=>{setMode(m);setScreen(m==="trainer"?"command":"pathway");setClient(null);}} style={{background:mode===m?T.volt:"transparent",border:"none",borderRadius:T.r16,padding:`${T.s6}px ${T.s12}px`,color:mode===m?"#000":T.gray,fontSize:T.xs,fontWeight:700,cursor:"pointer",textTransform:"capitalize",letterSpacing:0.5,transition:"all 0.15s"}}>{m}</button>
              ))}
            </div>
          </div>
        </header>

        {/* Screens */}
        <main style={{overflowY:"auto",paddingBottom:showBottomNav?"72px":"0"}}>
          {mode==="athlete"&&<>
            {screen==="pathway"   &&<PathwaySelect onSelect={onSelectPathway}/>}
            {screen==="dashboard" &&<AthleteDashboard pathway={pathway} onNav={onNav}/>}
            {screen==="nutrition" &&<NutritionDashboard pathway={pathway}/>}
            {screen==="supplement"&&(
              <div style={{padding:`${T.s24}px ${T.s20}px`}}>
                <div style={{color:T.gray,fontSize:T.xs,letterSpacing:1.6,textTransform:"uppercase",marginBottom:T.s6}}>Recovery</div>
                <div style={{color:T.white,fontFamily:"'Bebas Neue',sans-serif",fontSize:T.disp,letterSpacing:1,lineHeight:0.92}}>WELLNESS<br/><span style={{color:T.purple}}>STACK</span></div>
                <div style={{color:T.offwhite,fontSize:T.sm,lineHeight:1.65,marginTop:T.s14}}>Your personalized {PATHWAYS[pathway].label} supplement protocol is visible on the Home tab under Recovery Stack. Correlation data updates weekly based on your logged consistency.</div>
              </div>
            )}
            {screen==="progress"  &&(
              <div style={{padding:`${T.s24}px ${T.s20}px`}}>
                <div style={{color:T.gray,fontSize:T.xs,letterSpacing:1.6,textTransform:"uppercase",marginBottom:T.s6}}>Your Journey</div>
                <div style={{color:T.white,fontFamily:"'Bebas Neue',sans-serif",fontSize:T.disp,letterSpacing:1,lineHeight:0.92}}>PROGRESS<br/><span style={{color:PATHWAYS[pathway].color}}>REPORT</span></div>
                <div style={{marginTop:T.s24}}>
                  {[["Resting HR","62 bpm","↓4 bpm — 3wk trend",T.green],["Movement Score","88/100","Up from 72 at intake",T.teal],["HRV Baseline","58ms","↑12ms since start",T.green],["Posture Score","84/100","Shoulder alignment +18%",T.blue]].map(([l,v,s,c])=>(
                    <div key={l} style={{background:T.surface,border:`1px solid ${T.border}`,borderRadius:T.r12,padding:T.s14,marginBottom:T.s8,display:"flex",justifyContent:"space-between",alignItems:"center"}}>
                      <div><div style={{color:T.white,fontSize:T.sm,fontWeight:700}}>{l}</div><div style={{color:T.gray,fontSize:T.xs,marginTop:T.s2}}>{s}</div></div>
                      <div style={{color:c,fontFamily:"'Bebas Neue',sans-serif",fontSize:T.xl}}>{v}</div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </>}

          {mode==="trainer"&&<>
            {screen==="command" &&<TrainerERP onClient={c=>{setClient(c);setScreen("client");}}/>}
            {screen==="bulk"    &&<BulkImport onBack={()=>setScreen("command")}/>}
            {screen==="client"  &&client&&(
              <div style={{padding:`${T.s14}px ${T.s20}px`}}>
                <button onClick={()=>setScreen("command")} style={{background:"none",border:"none",cursor:"pointer",display:"flex",alignItems:"center",gap:T.s6,marginBottom:T.s16}}><Icon name="arrowL" size={14} color={T.volt}/><span style={{color:T.volt,fontSize:T.sm,fontWeight:700}}>Back</span></button>
                <div style={{display:"flex",gap:T.s12,alignItems:"center",marginBottom:T.s20}}>
                  <Avatar name={client.name} size={52} color={client.color} dot={client.alert?"alert":"online"}/>
                  <div>
                    <div style={{display:"flex",gap:T.s8,marginBottom:T.s6}}><Badge color={client.color}>{client.status}</Badge><Badge color={PATHWAYS[client.pathway]?.color||T.volt}>{PATHWAYS[client.pathway]?.label||client.pathway}</Badge></div>
                    <div style={{color:T.white,fontFamily:"'Bebas Neue',sans-serif",fontSize:T.xl}}>{client.name}</div>
                    <div style={{color:T.gray,fontSize:T.sm}}>{client.goal} · ${client.mrr}/mo</div>
                  </div>
                </div>
                <div style={{display:"flex",gap:T.s8,marginBottom:T.s20}}>
                  <Tile label="Adherence" value={`${client.adherence}%`} accent={client.adherence>=85?T.green:T.amber}/>
                  <Tile label="Streak" value={`${client.streak}d`} accent={T.amber}/>
                  <Tile label="MRR" value={`$${client.mrr}`} accent={T.green}/>
                </div>
                {client.alert&&<div style={{background:`${(()=>{const ac=client.alert.type==="recovery"?T.amber:client.alert.type==="nutrition"?T.blue:T.red;return ac+"10"})()}`,border:`1px solid ${(()=>{const ac=client.alert.type==="recovery"?T.amber:client.alert.type==="nutrition"?T.blue:T.red;return ac+"30"})()}`,borderRadius:T.r12,padding:T.s14,marginBottom:T.s16,display:"flex",gap:T.s8,alignItems:"center"}}><Icon name="warning" size={14} color={client.alert.type==="recovery"?T.amber:client.alert.type==="nutrition"?T.blue:T.red}/><span style={{color:T.offwhite,fontSize:T.sm}}>{client.alert.msg}</span></div>}
                <Btn variant="primary" full onClick={()=>{}}>Open Plan Manager<Icon name="arrowR" size={14} color="#000"/></Btn>
              </div>
            )}
            {screen==="roster"  &&<TrainerERP onClient={c=>{setClient(c);setScreen("client");}}/>}
            {screen==="video"   &&<div style={{padding:`${T.s24}px ${T.s20}px`}}><div style={{color:T.white,fontFamily:"'Bebas Neue',sans-serif",fontSize:T.disp,letterSpacing:1,lineHeight:0.92}}>FORM<br/><span style={{color:T.blue}}>AUDIT</span></div><div style={{color:T.gray,fontSize:T.sm,marginTop:T.s14}}>Pending video uploads appear here. VOLT analyzes bar path, tempo, and depth — generating a pre-report for your review.</div></div>}
            {screen==="cast"    &&<div style={{padding:`${T.s24}px ${T.s20}px`}}><div style={{color:T.white,fontFamily:"'Bebas Neue',sans-serif",fontSize:T.disp,letterSpacing:1,lineHeight:0.92}}>BROAD<br/><span style={{color:T.purple}}>CAST</span></div><div style={{color:T.gray,fontSize:T.sm,marginTop:T.s14}}>Send tips, videos, and updates to all clients or a targeted segment. AI can draft content based on your coaching philosophy.</div></div>}
          </>}
        </main>

        {/* Bottom Nav */}
        {showBottomNav&&(
          <nav style={{position:"fixed",bottom:0,left:"50%",transform:"translateX(-50%)",width:"100%",maxWidth:430,background:`${T.bg}f4`,backdropFilter:"blur(20px)",borderTop:`1px solid ${T.border}`,display:"flex",zIndex:200}}>
            {/* Special: trainer bulk import */}
            {mode==="trainer"&&(
              <button onClick={()=>setScreen("bulk")} style={{position:"absolute",top:-20,left:"50%",transform:"translateX(-50%)",background:T.volt,border:`3px solid ${T.bg}`,borderRadius:"50%",width:48,height:48,cursor:"pointer",display:"flex",alignItems:"center",justifyContent:"center",boxShadow:"0 4px 20px rgba(200,255,0,0.3)"}}>
                <Icon name="plus" size={20} color="#000"/>
              </button>
            )}
            <div style={{display:"flex",width:"100%",padding:`${T.s8}px 0 ${T.s20}px`}}>
              {nav.map(n=>(
                <button key={n.id} onClick={()=>setScreen(n.id)} style={{flex:1,background:"none",border:"none",display:"flex",flexDirection:"column",alignItems:"center",gap:T.s4,cursor:"pointer",padding:`${T.s4}px 0`}}>
                  <Icon name={n.icon} size={20} color={screen===n.id?PATHWAYS[pathway]?.color||T.volt:T.grayDim}/>
                  <span style={{fontSize:9,fontWeight:700,color:screen===n.id?PATHWAYS[pathway]?.color||T.volt:T.grayDim,letterSpacing:0.4,textTransform:"uppercase"}}>{n.label}</span>
                </button>
              ))}
            </div>
          </nav>
        )}
      </div>
    </>
  );
}
