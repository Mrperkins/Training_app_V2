import { useState, useEffect } from "react";

const T = {
  bg:"#07070A", surface:"#0D0D12", surfaceB:"#121218", surfaceC:"#17171F",
  border:"#1E1E28", borderB:"#27272F",
  volt:"#C8FF00", voltMid:"#96BF00", voltDim:"#5A7200", voltGlow:"rgba(200,255,0,0.08)",
  white:"#EEEEF2", offwhite:"#BBBBC4", gray:"#6B6B7A", grayDim:"#3A3A48",
  red:"#FF3F3F", redSoft:"rgba(255,63,63,0.08)",
  amber:"#F59E0B", amberSoft:"rgba(245,158,11,0.08)",
  blue:"#3D8EFF", blueSoft:"rgba(61,142,255,0.08)",
  green:"#00C97A", greenSoft:"rgba(0,201,122,0.08)",
  purple:"#9B6DFF", purpleSoft:"rgba(155,109,255,0.08)",
  xs:10, sm:12, base:14, md:16, lg:20, xl:24, xxl:32, disp:42,
  sp4:4, sp6:6, sp8:8, sp10:10, sp12:12, sp14:14, sp16:16, sp20:20, sp24:24, sp32:32,
  r4:4, r6:6, r8:8, r10:10, r12:12, r14:14, r16:16, r20:20,
};

// ── SVG Icons ────────────────────────────────────────────────────
const Icon = ({ name, size=16, color=T.gray, style={} }) => {
  const p = {
    bolt:       <path strokeLinecap="round" strokeLinejoin="round" d="M13 2L4.5 13H11L9 22L19.5 9H13L13 2Z"/>,
    users:      <><path strokeLinecap="round" strokeLinejoin="round" d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2"/><circle cx="9" cy="7" r="4"/><path strokeLinecap="round" d="M23 21v-2a4 4 0 00-3-3.87"/><path strokeLinecap="round" d="M16 3.13a4 4 0 010 7.75"/></>,
    activity:   <polyline strokeLinecap="round" strokeLinejoin="round" points="22 12 18 12 15 21 9 3 6 12 2 12"/>,
    video:      <><polygon strokeLinecap="round" strokeLinejoin="round" points="23 7 16 12 23 17 23 7"/><rect x="1" y="5" width="15" height="14" rx="2" ry="2"/></>,
    mail:       <><path strokeLinecap="round" strokeLinejoin="round" d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"/><polyline strokeLinecap="round" strokeLinejoin="round" points="22,6 12,13 2,6"/></>,
    home:       <><path strokeLinecap="round" strokeLinejoin="round" d="M3 9l9-7 9 7v11a2 2 0 01-2 2H5a2 2 0 01-2-2z"/><polyline strokeLinecap="round" strokeLinejoin="round" points="9 22 9 12 15 12 15 22"/></>,
    arrowL:     <><line x1="19" y1="12" x2="5" y2="12" strokeLinecap="round"/><polyline strokeLinecap="round" strokeLinejoin="round" points="12 19 5 12 12 5"/></>,
    arrowR:     <><line x1="5" y1="12" x2="19" y2="12" strokeLinecap="round"/><polyline strokeLinecap="round" strokeLinejoin="round" points="12 5 19 12 12 19"/></>,
    check:      <polyline strokeLinecap="round" strokeLinejoin="round" points="20 6 9 17 4 12"/>,
    close:      <><line x1="18" y1="6" x2="6" y2="18" strokeLinecap="round"/><line x1="6" y1="6" x2="18" y2="18" strokeLinecap="round"/></>,
    plus:       <><line x1="12" y1="5" x2="12" y2="19" strokeLinecap="round"/><line x1="5" y1="12" x2="19" y2="12" strokeLinecap="round"/></>,
    mic:        <><path strokeLinecap="round" strokeLinejoin="round" d="M12 1a3 3 0 00-3 3v8a3 3 0 006 0V4a3 3 0 00-3-3z"/><path strokeLinecap="round" strokeLinejoin="round" d="M19 10v2a7 7 0 01-14 0v-2"/><line x1="12" y1="19" x2="12" y2="23" strokeLinecap="round"/><line x1="8" y1="23" x2="16" y2="23" strokeLinecap="round"/></>,
    swap:       <><polyline strokeLinecap="round" strokeLinejoin="round" points="17 1 21 5 17 9"/><path strokeLinecap="round" strokeLinejoin="round" d="M3 11V9a4 4 0 014-4h14"/><polyline strokeLinecap="round" strokeLinejoin="round" points="7 23 3 19 7 15"/><path strokeLinecap="round" strokeLinejoin="round" d="M21 13v2a4 4 0 01-4 4H3"/></>,
    heart:      <path strokeLinecap="round" strokeLinejoin="round" d="M20.84 4.61a5.5 5.5 0 00-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 00-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 000-7.78z"/>,
    moon:       <path strokeLinecap="round" strokeLinejoin="round" d="M21 12.79A9 9 0 1111.21 3 7 7 0 0021 12.79z"/>,
    camera:     <><path strokeLinecap="round" strokeLinejoin="round" d="M23 19a2 2 0 01-2 2H3a2 2 0 01-2-2V8a2 2 0 012-2h4l2-3h6l2 3h4a2 2 0 012 2z"/><circle cx="12" cy="13" r="4"/></>,
    warning:    <><path strokeLinecap="round" strokeLinejoin="round" d="M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13" strokeLinecap="round"/><line x1="12" y1="17" x2="12.01" y2="17" strokeLinecap="round"/></>,
    send:       <><line x1="22" y1="2" x2="11" y2="13" strokeLinecap="round"/><polygon strokeLinecap="round" strokeLinejoin="round" points="22 2 15 22 11 13 2 9 22 2"/></>,
    play:       <polygon strokeLinecap="round" strokeLinejoin="round" points="5 3 19 12 5 21 5 3"/>,
    bar:        <><line x1="18" y1="20" x2="18" y2="10" strokeLinecap="round"/><line x1="12" y1="20" x2="12" y2="4" strokeLinecap="round"/><line x1="6" y1="20" x2="6" y2="14" strokeLinecap="round"/></>,
    refresh:    <><polyline strokeLinecap="round" strokeLinejoin="round" points="23 4 23 10 17 10"/><path strokeLinecap="round" strokeLinejoin="round" d="M20.49 15a9 9 0 11-2.12-9.36L23 10"/></>,
    eye:        <><path strokeLinecap="round" strokeLinejoin="round" d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></>,
    cpu:        <><rect x="4" y="4" width="16" height="16" rx="2" ry="2"/><rect x="9" y="9" width="6" height="6"/><line x1="9" y1="1" x2="9" y2="4"/><line x1="15" y1="1" x2="15" y2="4"/><line x1="9" y1="20" x2="9" y2="23"/><line x1="15" y1="20" x2="15" y2="23"/><line x1="20" y1="9" x2="23" y2="9"/><line x1="20" y1="14" x2="23" y2="14"/><line x1="1" y1="9" x2="4" y2="9"/><line x1="1" y1="14" x2="4" y2="14"/></>,
    trendUp:    <><polyline strokeLinecap="round" strokeLinejoin="round" points="23 6 13.5 15.5 8.5 10.5 1 18"/><polyline strokeLinecap="round" strokeLinejoin="round" points="17 6 23 6 23 12"/></>,
  };
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={1.75} style={{display:"block",flexShrink:0,...style}}>
      {p[name]}
    </svg>
  );
};

// ── Primitives ───────────────────────────────────────────────────
const Badge = ({children,color=T.volt}) => (
  <span style={{background:`${color}18`,border:`1px solid ${color}40`,color,fontSize:T.xs,fontWeight:700,letterSpacing:1.4,textTransform:"uppercase",padding:"2px 6px",borderRadius:T.r4,fontFamily:"'Bebas Neue',sans-serif",whiteSpace:"nowrap",display:"inline-block"}}>{children}</span>
);

const ProgressBar = ({value,color=T.volt,height=3}) => (
  <div style={{background:T.surfaceC,borderRadius:height,height,overflow:"hidden"}}>
    <div style={{height:"100%",borderRadius:height,width:`${Math.min(100,Math.max(0,value))}%`,background:`linear-gradient(90deg,${color}70,${color})`,transition:"width 0.5s cubic-bezier(0.4,0,0.2,1)"}}/>
  </div>
);

const Avatar = ({name,size=40,color=T.volt,dot}) => {
  const initials = name.split(" ").map(n=>n[0]).join("").slice(0,2).toUpperCase();
  return (
    <div style={{position:"relative",flexShrink:0}}>
      <div style={{width:size,height:size,borderRadius:"50%",background:`${color}14`,border:`1.5px solid ${color}40`,display:"flex",alignItems:"center",justifyContent:"center",fontFamily:"'Bebas Neue',sans-serif",fontSize:size*0.32,color,letterSpacing:0.5}}>{initials}</div>
      {dot && <div style={{position:"absolute",bottom:0,right:0,width:9,height:9,borderRadius:"50%",background:dot==="alert"?T.red:dot==="warn"?T.amber:T.green,border:`2px solid ${T.bg}`}}/>}
    </div>
  );
};

const Metric = ({label,value,sub,accent=T.white,trend}) => (
  <div style={{background:T.surface,border:`1px solid ${T.border}`,borderRadius:T.r12,padding:T.sp14,flex:1,minWidth:0}}>
    <div style={{color:T.gray,fontSize:T.xs,letterSpacing:1.3,textTransform:"uppercase",marginBottom:T.sp6}}>{label}</div>
    <div style={{display:"flex",alignItems:"flex-end",gap:T.sp4}}>
      <div style={{color:accent,fontFamily:"'Bebas Neue',sans-serif",fontSize:T.xl,letterSpacing:0.5,lineHeight:1}}>{value}</div>
      {trend!==undefined && <div style={{color:trend>0?T.green:T.red,fontSize:T.xs,fontWeight:700,paddingBottom:2}}>{trend>0?"+":""}{trend}%</div>}
    </div>
    {sub && <div style={{color:T.gray,fontSize:T.xs,marginTop:T.sp4}}>{sub}</div>}
  </div>
);

const Btn = ({children,variant="primary",color,onClick,full,size="md",disabled,style={}}) => {
  const ac = color||T.volt;
  const base = {display:"flex",alignItems:"center",justifyContent:"center",gap:T.sp8,borderRadius:T.r10,cursor:disabled?"not-allowed":"pointer",opacity:disabled?0.4:1,transition:"opacity 0.15s",fontWeight:700,...style};
  const sz = size==="sm"?{padding:`${T.sp6}px ${T.sp12}px`,fontSize:T.xs,letterSpacing:0.6,fontFamily:"'DM Sans',sans-serif"}:{padding:`${T.sp12}px ${T.sp20}px`,fontSize:T.sm,letterSpacing:1.2,textTransform:"uppercase",fontFamily:"'Bebas Neue',sans-serif"};
  const v = variant==="primary"?{background:ac,border:"none",color:"#000"}:variant==="outline"?{background:"none",border:`1px solid ${T.border}`,color:T.offwhite}:{background:`${ac}14`,border:`1px solid ${ac}30`,color:ac};
  return <button onClick={onClick} disabled={disabled} style={{...base,...sz,...v,width:full?"100%":"auto"}}>{children}</button>;
};

const acColor = type => type==="recovery"?T.amber:type==="nutrition"?T.blue:T.red;

const callAI = async (system,prompt) => {
  const r = await fetch("https://api.anthropic.com/v1/messages",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({model:"claude-sonnet-4-20250514",max_tokens:1000,system,messages:[{role:"user",content:prompt}]})});
  const d = await r.json(); return d.content?.[0]?.text||"";
};

// ── Data ─────────────────────────────────────────────────────────
const CLIENTS = [
  {id:1,name:"Marcus Johnson", goal:"Hypertrophy",     accentColor:T.volt,  status:"elite",   adherence:94,streak:11,hrv:62,sleep:7.2,plan:{name:"Push / Pull / Legs",week:6,total:12},alert:null},
  {id:2,name:"Keisha Thompson",goal:"Fat Loss + Tone", accentColor:T.blue,  status:"active",  adherence:79,streak:4, hrv:48,sleep:6.4,plan:{name:"Full Body 3×",       week:3,total:8}, alert:{type:"nutrition",msg:"Protein 38% below weekly target"}},
  {id:3,name:"Devon Richards", goal:"Powerlifting",    accentColor:T.amber, status:"elite",   adherence:97,streak:22,hrv:38,sleep:5.8,plan:{name:"Conjugate Method",   week:9,total:16},alert:{type:"recovery",msg:"HRV down 24% — deload recommended"}},
  {id:4,name:"Priya Sharma",   goal:"General Fitness", accentColor:T.red,   status:"at-risk", adherence:58,streak:0, hrv:0, sleep:0,  plan:null,                                        alert:{type:"missed",  msg:"3 consecutive sessions missed"}},
];

// ─────────────────────────────────────────────────────────────────
// COMMAND CENTER
// ─────────────────────────────────────────────────────────────────
const CommandCenter = ({onClient,onNav}) => {
  const [briefing,setBriefing]=useState("");
  const [bLoading,setBLoading]=useState(true);

  const fetchBriefing=async()=>{
    setBLoading(true);
    const summary=CLIENTS.map(c=>`${c.name}: ${c.goal}, adherence ${c.adherence}%, HRV ${c.hrv}${c.alert?", ALERT: "+c.alert.msg:""}`).join("\n");
    const t=await callAI("You are VOLT AI, a trainer's command system. Morning briefing: one priority client, 2–3 specific actions, one strategic observation. Three short labeled paragraphs. Clinical and direct. No bullet points within paragraphs.",`Roster:\n${summary}`).catch(()=>"Briefing unavailable.");
    setBriefing(t);setBLoading(false);
  };
  useEffect(()=>{fetchBriefing();},[]);

  const alerts=CLIENTS.filter(c=>c.alert);

  return (
    <div style={{padding:`0 0 ${T.sp32*3}px`}}>
      <div style={{padding:`${T.sp24}px ${T.sp20}px ${T.sp16}px`}}>
        <div style={{color:T.gray,fontSize:T.xs,letterSpacing:1.6,textTransform:"uppercase",marginBottom:T.sp6}}>Monday · Apr 20</div>
        <div style={{color:T.white,fontFamily:"'Bebas Neue',sans-serif",fontSize:T.disp,letterSpacing:1,lineHeight:0.95}}>COMMAND<br/><span style={{color:T.volt}}>CENTER</span></div>
      </div>

      {/* AI Briefing */}
      <div style={{padding:`0 ${T.sp20}px ${T.sp20}px`}}>
        <div style={{background:T.surface,border:`1px solid ${T.volt}28`,borderRadius:T.r16,padding:T.sp20,position:"relative",overflow:"hidden"}}>
          <div style={{position:"absolute",top:-50,right:-50,width:200,height:200,background:T.voltGlow,borderRadius:"50%",filter:"blur(60px)",pointerEvents:"none"}}/>
          <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:T.sp14,position:"relative"}}>
            <div style={{display:"flex",gap:T.sp8,alignItems:"center"}}>
              <div style={{width:28,height:28,borderRadius:T.r6,background:`${T.volt}18`,border:`1px solid ${T.volt}35`,display:"flex",alignItems:"center",justifyContent:"center"}}>
                <Icon name="cpu" size={13} color={T.volt}/>
              </div>
              <span style={{color:T.volt,fontSize:T.sm,fontWeight:700,letterSpacing:0.4}}>AI Morning Briefing</span>
            </div>
            <button onClick={fetchBriefing} style={{background:"none",border:`1px solid ${T.border}`,borderRadius:T.r6,padding:`${T.sp4}px ${T.sp8}px`,cursor:"pointer",display:"flex",alignItems:"center",gap:T.sp4}}>
              <Icon name="refresh" size={12} color={T.gray}/>
            </button>
          </div>
          <div style={{color:T.offwhite,fontSize:T.sm,lineHeight:1.8,whiteSpace:"pre-wrap",maxHeight:220,overflowY:"auto",position:"relative"}}>
            {bLoading?<div style={{display:"flex",gap:T.sp6,paddingTop:T.sp8}}>{[0,1,2].map(i=><div key={i} style={{width:6,height:6,borderRadius:"50%",background:T.volt,animation:`dot 1.2s ${i*0.2}s infinite`}}/>)}</div>:briefing}
          </div>
        </div>
      </div>

      {/* Stats */}
      <div style={{padding:`0 ${T.sp20}px ${T.sp20}px`,display:"flex",gap:T.sp8}}>
        <Metric label="Clients" value={CLIENTS.length} sub="active" accent={T.volt}/>
        <Metric label="Alerts" value={alerts.length} sub="flagged" accent={alerts.length>0?T.red:T.gray}/>
        <Metric label="Elite" value={CLIENTS.filter(c=>c.status==="elite").length} sub="peak form" accent={T.amber}/>
      </div>

      {/* Alerts */}
      <div style={{padding:`0 ${T.sp20}px ${T.sp20}px`}}>
        <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:T.sp12}}>
          <div style={{display:"flex",gap:T.sp8,alignItems:"center"}}>
            <Icon name="warning" size={14} color={T.red}/>
            <span style={{color:T.white,fontSize:T.sm,fontWeight:700}}>Auto-Regulation Alerts</span>
          </div>
          <Badge color={T.red}>{alerts.length} active</Badge>
        </div>
        {alerts.map((c,i)=>{
          const ac=acColor(c.alert.type);
          return (
            <div key={i} onClick={()=>onClient(c)} style={{background:T.surface,border:`1px solid ${ac}28`,borderLeft:`3px solid ${ac}`,borderRadius:T.r12,padding:T.sp14,marginBottom:T.sp8,cursor:"pointer"}}>
              <div style={{display:"flex",gap:T.sp12,alignItems:"center"}}>
                <Avatar name={c.name} size={38} color={ac} dot="alert"/>
                <div style={{flex:1,minWidth:0}}>
                  <div style={{display:"flex",justifyContent:"space-between",alignItems:"center"}}>
                    <span style={{color:T.white,fontSize:T.base,fontWeight:700}}>{c.name}</span>
                    <Badge color={ac}>{c.alert.type}</Badge>
                  </div>
                  <div style={{color:ac,fontSize:T.sm,marginTop:T.sp4,lineHeight:1.4}}>{c.alert.msg}</div>
                  <div style={{display:"flex",gap:T.sp8,marginTop:T.sp10}}>
                    <Btn size="sm" variant="ghost" color={ac} onClick={e=>e.stopPropagation()}>Resolve</Btn>
                    <Btn size="sm" variant="outline" onClick={e=>e.stopPropagation()}>Snooze</Btn>
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Pending Approvals */}
      <div style={{padding:`0 ${T.sp20}px ${T.sp20}px`}}>
        <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:T.sp12}}>
          <div style={{display:"flex",gap:T.sp8,alignItems:"center"}}>
            <Icon name="check" size={14} color={T.volt}/>
            <span style={{color:T.white,fontSize:T.sm,fontWeight:700}}>Pending Approvals</span>
          </div>
          <span style={{color:T.gray,fontSize:T.xs,letterSpacing:0.5}}>AI auto-progression</span>
        </div>
        {[
          {client:"Marcus Johnson", change:"Bench Press  185 → 210 lbs × 8", reason:"All sets RPE ≤8 last session.",       conf:92,color:T.volt},
          {client:"Keisha Thompson",change:"Hip Thrust  135 → 145 lbs",       reason:"Completed 3×10 at RPE 7 twice.",     conf:88,color:T.blue},
          {client:"Devon Richards", change:"Deload — 50% volume this week",    reason:"HRV trending down, CNS load high.",  conf:96,color:T.amber},
        ].map((a,i)=>(
          <div key={i} style={{background:T.surface,border:`1px solid ${T.border}`,borderRadius:T.r12,padding:T.sp14,marginBottom:T.sp8}}>
            <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",marginBottom:T.sp10}}>
              <div>
                <div style={{color:T.gray,fontSize:T.xs,letterSpacing:1.2,textTransform:"uppercase",marginBottom:T.sp4}}>{a.client}</div>
                <div style={{color:a.color,fontSize:T.base,fontWeight:700,fontFamily:"'Bebas Neue',sans-serif",letterSpacing:0.5}}>{a.change}</div>
                <div style={{color:T.gray,fontSize:T.sm,marginTop:T.sp6,lineHeight:1.5}}>{a.reason}</div>
              </div>
              <div style={{textAlign:"right",flexShrink:0,marginLeft:T.sp12}}>
                <div style={{color:T.green,fontFamily:"'Bebas Neue',sans-serif",fontSize:T.lg}}>{a.conf}</div>
                <div style={{color:T.gray,fontSize:T.xs}}>conf %</div>
              </div>
            </div>
            <div style={{display:"flex",gap:T.sp6}}>
              <Btn size="sm" variant="ghost" color={a.color} style={{flex:1}}>
                <Icon name="check" size={11} color={a.color}/> Approve & Push
              </Btn>
              <Btn size="sm" variant="outline">Edit</Btn>
              <Btn size="sm" variant="outline"><Icon name="close" size={11} color={T.gray}/></Btn>
            </div>
          </div>
        ))}
      </div>

      {/* Tools */}
      <div style={{padding:`0 ${T.sp20}px`}}>
        <div style={{color:T.gray,fontSize:T.xs,letterSpacing:1.4,textTransform:"uppercase",marginBottom:T.sp12}}>Tools</div>
        <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:T.sp8}}>
          {[{label:"Roster",icon:"users",color:T.volt,s:"roster"},{label:"Form Audit",icon:"video",color:T.blue,s:"formaudit"},{label:"Broadcast",icon:"mail",color:T.purple,s:"broadcast"},{label:"Add Client",icon:"plus",color:T.green,s:"add"}].map(a=>(
            <button key={a.label} onClick={()=>onNav(a.s)} style={{background:T.surface,border:`1px solid ${T.border}`,borderRadius:T.r12,padding:`${T.sp16}px ${T.sp14}px`,cursor:"pointer",display:"flex",alignItems:"center",gap:T.sp10}}>
              <div style={{width:34,height:34,borderRadius:T.r8,background:`${a.color}12`,border:`1px solid ${a.color}28`,display:"flex",alignItems:"center",justifyContent:"center"}}>
                <Icon name={a.icon} size={15} color={a.color}/>
              </div>
              <span style={{color:T.white,fontSize:T.base,fontWeight:700}}>{a.label}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};

// ─────────────────────────────────────────────────────────────────
// ROSTER
// ─────────────────────────────────────────────────────────────────
const RosterScreen = ({onClient,onAdd}) => (
  <div style={{padding:`0 0 ${T.sp32*3}px`}}>
    <div style={{padding:`${T.sp24}px ${T.sp20}px ${T.sp16}px`}}>
      <div style={{color:T.gray,fontSize:T.xs,letterSpacing:1.6,textTransform:"uppercase",marginBottom:T.sp6}}>VOLT Trainer</div>
      <div style={{color:T.white,fontFamily:"'Bebas Neue',sans-serif",fontSize:T.disp,letterSpacing:1,lineHeight:0.95}}>CLIENT<br/><span style={{color:T.volt}}>ROSTER</span></div>
    </div>
    <div style={{padding:`0 ${T.sp20}px`}}>
      {CLIENTS.map(c=>(
        <div key={c.id} onClick={()=>onClient(c)} style={{background:T.surface,border:`1px solid ${T.border}`,borderLeft:`3px solid ${c.accentColor}`,borderRadius:T.r14,padding:T.sp16,marginBottom:T.sp10,cursor:"pointer"}}>
          <div style={{display:"flex",gap:T.sp12,alignItems:"center"}}>
            <Avatar name={c.name} size={44} color={c.accentColor} dot={c.alert?"alert":"online"}/>
            <div style={{flex:1,minWidth:0}}>
              <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start"}}>
                <div>
                  <div style={{color:T.white,fontSize:T.base,fontWeight:700,marginBottom:T.sp2}}>{c.name}</div>
                  <div style={{color:T.gray,fontSize:T.sm}}>{c.goal}</div>
                </div>
                <Badge color={c.status==="at-risk"?T.red:c.status==="elite"?T.amber:c.accentColor}>{c.status==="at-risk"?"At Risk":c.status==="elite"?"Elite":"Active"}</Badge>
              </div>
              <div style={{marginTop:T.sp12}}>
                <div style={{display:"flex",justifyContent:"space-between",marginBottom:T.sp4}}>
                  <span style={{color:T.gray,fontSize:T.xs}}>Adherence</span>
                  <span style={{color:c.adherence>=85?T.green:c.adherence>=70?T.amber:T.red,fontSize:T.xs,fontWeight:700}}>{c.adherence}%</span>
                </div>
                <ProgressBar value={c.adherence} color={c.adherence>=85?T.green:c.adherence>=70?T.amber:T.red}/>
              </div>
              <div style={{display:"flex",gap:T.sp16,marginTop:T.sp10}}>
                <div style={{display:"flex",gap:T.sp6,alignItems:"center"}}><Icon name="trendUp" size={11} color={T.amber}/><span style={{color:T.gray,fontSize:T.xs}}>{c.streak}d streak</span></div>
                {c.hrv>0&&<div style={{display:"flex",gap:T.sp6,alignItems:"center"}}><Icon name="heart" size={11} color={c.hrv>=50?T.green:T.amber}/><span style={{color:T.gray,fontSize:T.xs}}>HRV {c.hrv}</span></div>}
                {c.sleep>0&&<div style={{display:"flex",gap:T.sp6,alignItems:"center"}}><Icon name="moon" size={11} color={c.sleep>=7?T.green:T.amber}/><span style={{color:T.gray,fontSize:T.xs}}>{c.sleep}h</span></div>}
              </div>
            </div>
          </div>
          {c.alert&&(
            <div style={{marginTop:T.sp12,padding:`${T.sp8}px ${T.sp10}px`,background:`${acColor(c.alert.type)}10`,border:`1px solid ${acColor(c.alert.type)}22`,borderRadius:T.r8,display:"flex",gap:T.sp8,alignItems:"center"}}>
              <Icon name="warning" size={12} color={acColor(c.alert.type)}/>
              <span style={{color:acColor(c.alert.type),fontSize:T.sm}}>{c.alert.msg}</span>
            </div>
          )}
        </div>
      ))}
      <button onClick={onAdd} style={{width:"100%",background:"none",border:`1.5px dashed ${T.borderB}`,borderRadius:T.r14,padding:T.sp20,cursor:"pointer",display:"flex",alignItems:"center",justifyContent:"center",gap:T.sp8}}>
        <Icon name="plus" size={15} color={T.gray}/>
        <span style={{color:T.gray,fontSize:T.base,fontWeight:600}}>Add New Client</span>
      </button>
    </div>
  </div>
);

// ─────────────────────────────────────────────────────────────────
// CLIENT DETAIL
// ─────────────────────────────────────────────────────────────────
const ClientDetail = ({client,onBack,onPlanManager}) => {
  const [tab,setTab]=useState("overview");
  const [insight,setInsight]=useState("");
  const [iLoad,setILoad]=useState(true);

  const refresh=async()=>{
    setILoad(true);
    const t=await callAI("You are VOLT AI. 2–3 sentence coaching insight. Cite numbers. Direct.","Client: "+client.name+", Goal: "+client.goal+", Adherence: "+client.adherence+"%, HRV: "+client.hrv+", Sleep: "+client.sleep+"h, Alert: "+(client.alert?.msg||"none")).catch(()=>"Unavailable.");
    setInsight(t);setILoad(false);
  };
  useEffect(()=>{refresh();},[]);

  return (
    <div style={{padding:`0 0 ${T.sp32*2}px`}}>
      <div style={{padding:`${T.sp14}px ${T.sp20}px ${T.sp16}px`,borderBottom:`1px solid ${T.border}`}}>
        <button onClick={onBack} style={{background:"none",border:"none",cursor:"pointer",display:"flex",alignItems:"center",gap:T.sp6,marginBottom:T.sp16}}>
          <Icon name="arrowL" size={14} color={T.volt}/><span style={{color:T.volt,fontSize:T.sm,fontWeight:700}}>Back</span>
        </button>
        <div style={{display:"flex",gap:T.sp14,alignItems:"center"}}>
          <Avatar name={client.name} size={52} color={client.accentColor} dot={client.alert?"alert":"online"}/>
          <div style={{flex:1}}>
            <div style={{display:"flex",gap:T.sp8,marginBottom:T.sp6}}><Badge color={client.accentColor}>{client.status}</Badge>{client.streak>14&&<Badge color={T.amber}>Hot Streak</Badge>}</div>
            <div style={{color:T.white,fontFamily:"'Bebas Neue',sans-serif",fontSize:T.xl,letterSpacing:0.5}}>{client.name}</div>
            <div style={{color:T.gray,fontSize:T.sm,marginTop:T.sp2}}>{client.goal}</div>
          </div>
          <Btn size="sm" variant="ghost" color={T.volt}><Icon name="send" size={12} color={T.volt}/>Msg</Btn>
        </div>
      </div>

      <div style={{padding:`${T.sp12}px ${T.sp20}px`,display:"flex",gap:T.sp6,overflowX:"auto",borderBottom:`1px solid ${T.border}`}}>
        {["overview","biometrics","nutrition","plan"].map(t=>(
          <button key={t} onClick={()=>setTab(t)} style={{background:tab===t?T.volt:"none",border:tab===t?"none":`1px solid ${T.border}`,color:tab===t?"#000":T.gray,borderRadius:T.r8,padding:`${T.sp6}px ${T.sp14}px`,fontSize:T.sm,fontWeight:700,cursor:"pointer",textTransform:"capitalize",whiteSpace:"nowrap",flexShrink:0}}>{t}</button>
        ))}
      </div>

      <div style={{padding:`${T.sp16}px ${T.sp20}px`}}>
        {tab==="overview"&&(
          <div>
            <div style={{background:T.surface,border:`1px solid ${T.volt}28`,borderRadius:T.r14,padding:T.sp16,marginBottom:T.sp14}}>
              <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:T.sp10}}>
                <div style={{display:"flex",gap:T.sp8,alignItems:"center"}}>
                  <div style={{width:26,height:26,borderRadius:T.r6,background:`${T.volt}16`,border:`1px solid ${T.volt}28`,display:"flex",alignItems:"center",justifyContent:"center"}}><Icon name="cpu" size={13} color={T.volt}/></div>
                  <span style={{color:T.volt,fontSize:T.sm,fontWeight:700}}>AI Insight</span>
                </div>
                <button onClick={refresh} style={{background:"none",border:`1px solid ${T.border}`,borderRadius:T.r6,padding:`${T.sp4}px ${T.sp8}px`,cursor:"pointer",display:"flex",alignItems:"center",gap:T.sp4}}><Icon name="refresh" size={11} color={T.gray}/></button>
              </div>
              <div style={{color:T.offwhite,fontSize:T.sm,lineHeight:1.7}}>
                {iLoad?<div style={{display:"flex",gap:6}}>{[0,1,2].map(i=><div key={i} style={{width:6,height:6,borderRadius:"50%",background:T.volt,animation:`dot 1.2s ${i*0.2}s infinite`}}/>)}</div>:insight}
              </div>
            </div>
            <div style={{display:"flex",gap:T.sp8,marginBottom:T.sp14}}>
              <Metric label="Adherence" value={`${client.adherence}%`} accent={client.adherence>=85?T.green:T.amber}/>
              <Metric label="Streak" value={`${client.streak}d`} accent={T.amber}/>
              <Metric label="Plan Wk" value={client.plan?.week||"—"} sub={client.plan?`of ${client.plan.total}`:"no plan"}/>
            </div>
            {client.alert&&(
              <div style={{background:`${acColor(client.alert.type)}10`,border:`1px solid ${acColor(client.alert.type)}28`,borderRadius:T.r12,padding:T.sp14,marginBottom:T.sp14}}>
                <div style={{display:"flex",gap:T.sp8,alignItems:"flex-start"}}>
                  <Icon name="warning" size={14} color={acColor(client.alert.type)} style={{marginTop:1}}/>
                  <div><div style={{color:acColor(client.alert.type),fontSize:T.sm,fontWeight:700,marginBottom:T.sp4}}>Active Alert</div><div style={{color:T.offwhite,fontSize:T.sm,lineHeight:1.5}}>{client.alert.msg}</div></div>
                </div>
              </div>
            )}
            <Btn variant="primary" full onClick={()=>onPlanManager(client)}>Plan Manager<Icon name="arrowR" size={14} color="#000"/></Btn>
          </div>
        )}

        {tab==="biometrics"&&(
          <div>
            <div style={{color:T.gray,fontSize:T.xs,letterSpacing:1.4,textTransform:"uppercase",marginBottom:T.sp12}}>Wearable Sync</div>
            <div style={{display:"flex",gap:T.sp8,marginBottom:T.sp20}}>
              {[{n:"Apple Watch",c:true},{n:"WHOOP",c:false},{n:"Garmin",c:false}].map((d,i)=>(
                <div key={i} style={{flex:1,background:T.surface,border:`1px solid ${d.c?T.green:T.border}`,borderRadius:T.r10,padding:`${T.sp10}px ${T.sp8}px`,textAlign:"center"}}>
                  <div style={{color:d.c?T.green:T.gray,fontSize:T.xs,fontWeight:700}}>{d.n}</div>
                  <div style={{color:d.c?T.green:T.grayDim,fontSize:T.xs,marginTop:T.sp2}}>{d.c?"Synced":"Connect"}</div>
                </div>
              ))}
            </div>
            <div style={{display:"flex",gap:T.sp8,marginBottom:T.sp20}}>
              <Metric label="HRV" value={client.hrv||"—"} sub="7-day avg (ms)" accent={client.hrv>=50?T.green:T.amber}/>
              <Metric label="Sleep" value={client.sleep?`${client.sleep}h`:"—"} sub="last night" accent={client.sleep>=7?T.green:T.amber}/>
              <Metric label="RHR" value="62" sub="bpm" accent={T.green}/>
            </div>
            <div style={{color:T.gray,fontSize:T.xs,letterSpacing:1.4,textTransform:"uppercase",marginBottom:T.sp12}}>HRV — 7 Day Trend</div>
            <div style={{background:T.surface,border:`1px solid ${T.border}`,borderRadius:T.r14,padding:T.sp16,marginBottom:T.sp14}}>
              <div style={{display:"flex",alignItems:"flex-end",gap:T.sp6,height:72,marginBottom:T.sp12}}>
                {[58,62,55,60,65,48,client.hrv||55].map((v,i)=>(
                  <div key={i} style={{flex:1,display:"flex",flexDirection:"column",alignItems:"center",gap:T.sp4}}>
                    <div style={{width:"100%",height:`${(v/80)*72}px`,borderRadius:T.r4,background:v>=50?`${T.green}90`:`${T.amber}90`}}/>
                    <div style={{color:T.gray,fontSize:9}}>{["M","T","W","T","F","S","S"][i]}</div>
                  </div>
                ))}
              </div>
              <div style={{display:"flex",gap:T.sp8,alignItems:"center",paddingTop:T.sp10,borderTop:`1px solid ${T.border}`}}>
                <Icon name="cpu" size={13} color={T.volt}/>
                <span style={{color:T.offwhite,fontSize:T.sm,lineHeight:1.5}}>{client.hrv>=50?"Recovery optimal — high intensity appropriate today.":"HRV below baseline — reduce session intensity by 15%."}</span>
              </div>
            </div>
          </div>
        )}

        {tab==="nutrition"&&(
          <div>
            <div style={{color:T.gray,fontSize:T.xs,letterSpacing:1.4,textTransform:"uppercase",marginBottom:T.sp12}}>Today's Macros</div>
            <div style={{display:"flex",gap:T.sp8,marginBottom:T.sp20}}>
              {[{l:"Protein",cur:98,target:165,color:T.volt},{l:"Carbs",cur:245,target:280,color:T.blue},{l:"Fat",cur:62,target:75,color:T.amber}].map(m=>(
                <div key={m.l} style={{flex:1,background:T.surface,border:`1px solid ${T.border}`,borderRadius:T.r12,padding:T.sp12}}>
                  <div style={{color:T.gray,fontSize:T.xs,letterSpacing:1.2,textTransform:"uppercase",marginBottom:T.sp8}}>{m.l}</div>
                  <div style={{display:"flex",alignItems:"baseline",gap:T.sp4,marginBottom:T.sp8}}><span style={{color:m.color,fontFamily:"'Bebas Neue',sans-serif",fontSize:T.xl}}>{m.cur}</span><span style={{color:T.gray,fontSize:T.xs}}>/{m.target}g</span></div>
                  <ProgressBar value={(m.cur/m.target)*100} color={m.color} height={4}/>
                </div>
              ))}
            </div>
            {client.alert?.type==="nutrition"&&(
              <div style={{background:T.blueSoft,border:`1px solid ${T.blue}28`,borderRadius:T.r12,padding:T.sp14,marginBottom:T.sp14,display:"flex",gap:T.sp8,alignItems:"flex-start"}}>
                <Icon name="warning" size={14} color={T.blue} style={{marginTop:2}}/><div style={{color:T.offwhite,fontSize:T.sm,lineHeight:1.55}}>{client.alert.msg}. Recovery and hypertrophy targets at risk. Send a check-in.</div>
              </div>
            )}
            <div style={{color:T.gray,fontSize:T.xs,letterSpacing:1.4,textTransform:"uppercase",marginBottom:T.sp12}}>AI-Logged Meals</div>
            {[{meal:"Chicken rice bowl",time:"12:45",protein:42,kcal:580},{meal:"Protein shake + banana",time:"08:30",protein:28,kcal:320},{meal:"3 eggs, sourdough toast",time:"07:00",protein:22,kcal:410}].map((m,i)=>(
              <div key={i} style={{background:T.surface,border:`1px solid ${T.border}`,borderRadius:T.r10,padding:`${T.sp10}px ${T.sp14}px`,marginBottom:T.sp8,display:"flex",justifyContent:"space-between",alignItems:"center"}}>
                <div>
                  <div style={{display:"flex",gap:T.sp8,alignItems:"center"}}><Icon name="camera" size={12} color={T.gray}/><span style={{color:T.white,fontSize:T.sm,fontWeight:700}}>{m.meal}</span></div>
                  <div style={{color:T.gray,fontSize:T.xs,marginTop:T.sp4,marginLeft:20}}>{m.time}</div>
                </div>
                <div style={{textAlign:"right"}}><div style={{color:T.volt,fontSize:T.sm,fontWeight:700}}>{m.protein}g protein</div><div style={{color:T.gray,fontSize:T.xs}}>{m.kcal} kcal</div></div>
              </div>
            ))}
          </div>
        )}

        {tab==="plan"&&(
          <div>
            {client.plan?(
              <div style={{background:T.surface,border:`1px solid ${T.border}`,borderRadius:T.r14,padding:T.sp16,marginBottom:T.sp14}}>
                <Badge color={T.volt}>Active</Badge>
                <div style={{color:T.white,fontFamily:"'Bebas Neue',sans-serif",fontSize:T.xl,marginTop:T.sp8,marginBottom:T.sp4}}>{client.plan.name}</div>
                <div style={{color:T.gray,fontSize:T.sm,marginBottom:T.sp14}}>Week {client.plan.week} of {client.plan.total}</div>
                <ProgressBar value={(client.plan.week/client.plan.total)*100} height={5}/>
                <div style={{display:"flex",justifyContent:"space-between",marginTop:T.sp6}}><span style={{color:T.gray,fontSize:T.xs}}>Progress</span><span style={{color:T.volt,fontSize:T.xs,fontWeight:700}}>{Math.round((client.plan.week/client.plan.total)*100)}%</span></div>
              </div>
            ):(
              <div style={{background:T.surface,border:`1.5px dashed ${T.border}`,borderRadius:T.r14,padding:T.sp20,textAlign:"center",marginBottom:T.sp14}}>
                <Icon name="bar" size={24} color={T.grayDim} style={{margin:"0 auto",marginBottom:T.sp10}}/>
                <div style={{color:T.gray,fontSize:T.sm}}>No active plan assigned</div>
              </div>
            )}
            <Btn variant="primary" full onClick={()=>onPlanManager(client)}>Open Plan Manager<Icon name="arrowR" size={14} color="#000"/></Btn>
          </div>
        )}
      </div>
    </div>
  );
};

// ─────────────────────────────────────────────────────────────────
// PLAN MANAGER
// ─────────────────────────────────────────────────────────────────
const PlanManager = ({client,onBack}) => {
  const [tab,setTab]=useState("progression");
  const [suggestions,setSuggestions]=useState("");
  const [sLoad,setSLoad]=useState(false);
  const [pushed,setPushed]=useState(false);

  const analyze=async()=>{
    setSLoad(true);
    const t=await callAI("You are VOLT AI. Specific program modifications. Cite data, give exact changes. No generic advice.","Client: "+client.name+", Goal: "+client.goal+", Plan: "+client.plan?.name+", Week "+client.plan?.week+"/"+client.plan?.total+", Adherence: "+client.adherence+"%, HRV: "+client.hrv+", Alert: "+(client.alert?.msg||"none")+". Give 3–4 specific changes.").catch(()=>"Unavailable.");
    setSuggestions(t);setSLoad(false);
  };

  return (
    <div style={{padding:`0 0 ${T.sp32*2}px`}}>
      <div style={{padding:`${T.sp14}px ${T.sp20}px ${T.sp16}px`,borderBottom:`1px solid ${T.border}`}}>
        <button onClick={onBack} style={{background:"none",border:"none",cursor:"pointer",display:"flex",alignItems:"center",gap:T.sp6,marginBottom:T.sp14}}>
          <Icon name="arrowL" size={14} color={T.volt}/><span style={{color:T.volt,fontSize:T.sm,fontWeight:700}}>Back</span>
        </button>
        <div style={{display:"flex",gap:T.sp12,alignItems:"center"}}>
          <Avatar name={client.name} size={40} color={client.accentColor}/>
          <div>
            <div style={{color:T.white,fontFamily:"'Bebas Neue',sans-serif",fontSize:T.xl}}>{client.name}</div>
            <div style={{color:T.gray,fontSize:T.sm}}>Plan Manager</div>
          </div>
        </div>
      </div>

      <div style={{padding:`${T.sp12}px ${T.sp20}px`,display:"flex",gap:T.sp6,borderBottom:`1px solid ${T.border}`}}>
        {[["progression","Auto-Progress"],["modify","AI Modify"],["push","Push Plan"]].map(([k,l])=>(
          <button key={k} onClick={()=>setTab(k)} style={{background:tab===k?T.volt:"none",border:tab===k?"none":`1px solid ${T.border}`,color:tab===k?"#000":T.gray,borderRadius:T.r8,padding:`${T.sp6}px ${T.sp12}px`,fontSize:T.sm,fontWeight:700,cursor:"pointer",whiteSpace:"nowrap"}}>{l}</button>
        ))}
      </div>

      <div style={{padding:`${T.sp16}px ${T.sp20}px`}}>
        {tab==="progression"&&(
          <div>
            <div style={{background:T.surface,border:`1px solid ${T.volt}22`,borderRadius:T.r12,padding:T.sp14,marginBottom:T.sp16}}>
              <div style={{display:"flex",gap:T.sp8,alignItems:"center",marginBottom:T.sp8}}><Icon name="cpu" size={13} color={T.volt}/><span style={{color:T.volt,fontSize:T.sm,fontWeight:700}}>AI Auto-Progression</span></div>
              <div style={{color:T.offwhite,fontSize:T.sm,lineHeight:1.6}}>Based on last week's RPE logs, VOLT has calculated the following load progressions. Approve individually or all at once.</div>
            </div>
            {[
              {lift:"Bench Press",    from:"185 lbs × 8",to:"210 lbs × 8",   reason:"RPE ≤8 across all sets",              conf:92},
              {lift:"Barbell Squat", from:"275 lbs × 6",to:"285 lbs × 6",   reason:"Bar speed maintained at RPE 7.5",      conf:88},
              {lift:"Weighted Pull-up",from:"BW × 8",  to:"BW + 10 lbs × 8",reason:"Hit top of rep range twice",          conf:95},
              {lift:"Overhead Press", from:"130 lbs × 5",to:"130 lbs × 6", reason:"Plateau — rep PR before load increase", conf:78},
            ].map((p,i)=>(
              <div key={i} style={{background:T.surface,border:`1px solid ${T.border}`,borderRadius:T.r12,padding:T.sp14,marginBottom:T.sp8}}>
                <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",marginBottom:T.sp10}}>
                  <div>
                    <div style={{color:T.gray,fontSize:T.xs,letterSpacing:1.2,textTransform:"uppercase",marginBottom:T.sp4}}>{p.lift}</div>
                    <div style={{display:"flex",gap:T.sp8,alignItems:"center"}}>
                      <span style={{color:T.gray,fontSize:T.base}}>{p.from}</span>
                      <Icon name="arrowR" size={11} color={T.volt}/>
                      <span style={{color:T.volt,fontSize:T.base,fontWeight:700}}>{p.to}</span>
                    </div>
                    <div style={{color:T.gray,fontSize:T.sm,marginTop:T.sp6,fontStyle:"italic"}}>{p.reason}</div>
                  </div>
                  <div style={{textAlign:"right",flexShrink:0,marginLeft:T.sp12}}>
                    <div style={{color:T.green,fontFamily:"'Bebas Neue',sans-serif",fontSize:T.lg}}>{p.conf}%</div>
                    <div style={{color:T.gray,fontSize:T.xs}}>confidence</div>
                  </div>
                </div>
                <div style={{display:"flex",gap:T.sp6}}>
                  <Btn size="sm" variant="ghost" color={T.volt} style={{flex:1}}><Icon name="check" size={11} color={T.volt}/>Approve</Btn>
                  <Btn size="sm" variant="outline">Edit</Btn>
                  <Btn size="sm" variant="outline"><Icon name="close" size={11} color={T.gray}/></Btn>
                </div>
              </div>
            ))}
            <Btn variant="primary" full><Icon name="check" size={14} color="#000"/>Approve All & Push</Btn>
          </div>
        )}

        {tab==="modify"&&(
          <div>
            {!suggestions&&!sLoad&&(
              <div>
                <div style={{background:T.surface,border:`1px solid ${T.border}`,borderRadius:T.r14,padding:T.sp16,marginBottom:T.sp16}}>
                  <div style={{color:T.offwhite,fontSize:T.sm,lineHeight:1.65}}>VOLT AI will analyze {client.name}'s recent performance, HRV trend, and adherence to recommend specific program modifications.</div>
                </div>
                <Btn variant="primary" full onClick={analyze}><Icon name="cpu" size={14} color="#000"/>Analyze & Suggest</Btn>
              </div>
            )}
            {sLoad&&(
              <div style={{textAlign:"center",padding:`${T.sp32*2}px 0`}}>
                <div style={{color:T.volt,fontFamily:"'Bebas Neue',sans-serif",fontSize:T.xl,letterSpacing:2,marginBottom:T.sp12}}>ANALYZING</div>
                <div style={{display:"flex",gap:T.sp6,justifyContent:"center"}}>{[0,1,2,3].map(i=><div key={i} style={{width:7,height:7,borderRadius:"50%",background:T.volt,animation:`dot 1.2s ${i*0.15}s infinite`}}/>)}</div>
              </div>
            )}
            {suggestions&&!sLoad&&(
              <div>
                <div style={{background:T.surface,border:`1px solid ${T.volt}22`,borderRadius:T.r14,padding:T.sp16,marginBottom:T.sp14}}>
                  <div style={{display:"flex",gap:T.sp8,alignItems:"center",marginBottom:T.sp12}}><Icon name="cpu" size={14} color={T.volt}/><span style={{color:T.volt,fontSize:T.sm,fontWeight:700}}>Recommendations</span></div>
                  <div style={{color:T.offwhite,fontSize:T.sm,lineHeight:1.75,whiteSpace:"pre-wrap",maxHeight:300,overflowY:"auto"}}>{suggestions}</div>
                </div>
                <div style={{display:"flex",gap:T.sp8}}>
                  <Btn variant="outline" onClick={analyze}><Icon name="refresh" size={13} color={T.gray}/>Redo</Btn>
                  <Btn variant="primary" full onClick={()=>setTab("push")}>Apply & Push<Icon name="arrowR" size={14} color="#000"/></Btn>
                </div>
              </div>
            )}
          </div>
        )}

        {tab==="push"&&(
          <div>
            {!pushed?(
              <div>
                <div style={{background:T.surface,border:`1px solid ${T.volt}22`,borderRadius:T.r14,padding:T.sp16,marginBottom:T.sp16}}>
                  <div style={{color:T.offwhite,fontSize:T.sm,lineHeight:1.6}}>Changes will be sent to {client.name}'s app. They'll see updates at the start of their next session.</div>
                </div>
                {[{l:"Updated weekly schedule",d:"Modified days and session structure",on:true},{l:"Exercise modifications",d:"Swaps based on assessment and plateau data",on:true},{l:"New volume targets",d:"Adjusted sets, reps, and load",on:true},{l:"Trigger deload week",d:"Insert recovery week before next block",on:false}].map((item,i)=>(
                  <div key={i} style={{background:T.surface,border:`1px solid ${T.border}`,borderRadius:T.r10,padding:`${T.sp12}px ${T.sp14}px`,marginBottom:T.sp8,display:"flex",justifyContent:"space-between",alignItems:"center"}}>
                    <div><div style={{color:T.white,fontSize:T.sm,fontWeight:700,marginBottom:T.sp2}}>{item.l}</div><div style={{color:T.gray,fontSize:T.xs}}>{item.d}</div></div>
                    <div style={{width:40,height:22,borderRadius:11,padding:2,background:item.on?T.volt:T.surfaceC,border:`1px solid ${item.on?T.volt:T.border}`,display:"flex",alignItems:"center",justifyContent:item.on?"flex-end":"flex-start",cursor:"pointer",flexShrink:0}}>
                      <div style={{width:16,height:16,borderRadius:"50%",background:item.on?"#000":T.gray}}/>
                    </div>
                  </div>
                ))}
                <Btn variant="primary" full onClick={()=>setPushed(true)} style={{marginTop:T.sp12}}><Icon name="send" size={14} color="#000"/>Push to Client</Btn>
              </div>
            ):(
              <div style={{textAlign:"center",padding:`${T.sp32*2}px ${T.sp20}px`}}>
                <div style={{width:56,height:56,borderRadius:"50%",background:`${T.green}18`,border:`2px solid ${T.green}`,display:"flex",alignItems:"center",justifyContent:"center",margin:"0 auto",marginBottom:T.sp16}}><Icon name="check" size={24} color={T.green}/></div>
                <div style={{color:T.white,fontFamily:"'Bebas Neue',sans-serif",fontSize:T.xxl,letterSpacing:2,marginBottom:T.sp8}}>PUSHED</div>
                <div style={{color:T.gray,fontSize:T.sm,lineHeight:1.7}}>{client.name} has been notified.<br/>Changes live at their next session.</div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

// ─────────────────────────────────────────────────────────────────
// FORM AUDIT
// ─────────────────────────────────────────────────────────────────
const FormAudit = ({onBack}) => {
  const [selected,setSelected]=useState(null);
  const [analyzing,setAnalyzing]=useState(false);
  const [report,setReport]=useState(null);

  const run=async(c)=>{
    setSelected(c);setAnalyzing(true);setReport(null);
    const t=await callAI("You are VOLT AI form analysis. Generate a realistic barbell squat form pre-report: tempo, bar path, depth classification, 3 coaching cues, confidence score. Clinical language. Numbered cues.","Form audit for "+c.name+" — back squat 225 lbs. Find 2–3 real technical issues.").catch(()=>"Analysis failed.");
    setReport(t);setAnalyzing(false);
  };

  return (
    <div style={{padding:`0 0 ${T.sp32*2}px`}}>
      <div style={{padding:`${T.sp14}px ${T.sp20}px ${T.sp16}px`,borderBottom:`1px solid ${T.border}`}}>
        <button onClick={onBack} style={{background:"none",border:"none",cursor:"pointer",display:"flex",alignItems:"center",gap:T.sp6,marginBottom:T.sp14}}>
          <Icon name="arrowL" size={14} color={T.volt}/><span style={{color:T.volt,fontSize:T.sm,fontWeight:700}}>Back</span>
        </button>
        <div style={{color:T.gray,fontSize:T.xs,letterSpacing:1.6,textTransform:"uppercase",marginBottom:T.sp6}}>Predictive Coaching</div>
        <div style={{color:T.white,fontFamily:"'Bebas Neue',sans-serif",fontSize:T.disp,letterSpacing:1,lineHeight:0.95}}>FORM<br/><span style={{color:T.blue}}>AUDIT</span></div>
      </div>

      <div style={{padding:`${T.sp16}px ${T.sp20}px`}}>
        {!selected&&(
          <div>
            <div style={{background:T.blueSoft,border:`1px solid ${T.blue}28`,borderRadius:T.r12,padding:T.sp14,marginBottom:T.sp20,display:"flex",gap:T.sp8,alignItems:"flex-start"}}>
              <Icon name="cpu" size={14} color={T.blue} style={{marginTop:2}}/><div style={{color:T.offwhite,fontSize:T.sm,lineHeight:1.6}}>Clients upload lift videos. VOLT AI analyzes bar path, tempo, depth, and joint positioning — generating a pre-report for your review. Add corrections and send directly to the client.</div>
            </div>
            <div style={{color:T.gray,fontSize:T.xs,letterSpacing:1.4,textTransform:"uppercase",marginBottom:T.sp12}}>Pending — 3 uploads</div>
            {CLIENTS.slice(0,3).map(c=>(
              <div key={c.id} onClick={()=>run(c)} style={{background:T.surface,border:`1px solid ${T.border}`,borderRadius:T.r12,padding:T.sp14,marginBottom:T.sp8,cursor:"pointer",display:"flex",gap:T.sp12,alignItems:"center"}}>
                <div style={{width:60,height:52,borderRadius:T.r8,background:T.surfaceB,border:`1px solid ${T.border}`,display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0}}><Icon name="play" size={20} color={T.blue}/></div>
                <div style={{flex:1}}>
                  <div style={{color:T.white,fontSize:T.base,fontWeight:700}}>{c.name}</div>
                  <div style={{color:T.gray,fontSize:T.sm,marginTop:T.sp2}}>Back Squat · 225 lbs × 5 · 0:24</div>
                  <div style={{color:T.blue,fontSize:T.xs,marginTop:T.sp4}}>Uploaded 12 min ago</div>
                </div>
                <Badge color={T.blue}>Review</Badge>
              </div>
            ))}
          </div>
        )}

        {selected&&(
          <div>
            <div style={{display:"flex",gap:T.sp12,alignItems:"center",marginBottom:T.sp14}}>
              <Avatar name={selected.name} size={36} color={selected.accentColor}/>
              <div style={{flex:1}}><div style={{color:T.white,fontSize:T.base,fontWeight:700}}>{selected.name}</div><div style={{color:T.gray,fontSize:T.sm}}>Back Squat · 225 lbs × 5</div></div>
              <button onClick={()=>{setSelected(null);setReport(null);}} style={{background:"none",border:"none",cursor:"pointer"}}><Icon name="close" size={16} color={T.gray}/></button>
            </div>
            <div style={{width:"100%",aspectRatio:"16/9",background:T.surfaceB,border:`1px solid ${T.border}`,borderRadius:T.r12,display:"flex",alignItems:"center",justifyContent:"center",marginBottom:T.sp14,position:"relative"}}>
              <Icon name="play" size={40} color={T.blue}/>
              {analyzing&&<div style={{position:"absolute",top:T.sp10,right:T.sp10,background:T.bg,border:`1px solid ${T.blue}`,borderRadius:T.r6,padding:`${T.sp4}px ${T.sp8}px`,display:"flex",gap:T.sp6,alignItems:"center"}}><div style={{width:6,height:6,borderRadius:"50%",background:T.blue,animation:"dot 1s infinite"}}/><span style={{color:T.blue,fontSize:T.xs,fontWeight:700}}>Analyzing</span></div>}
            </div>
            {analyzing&&<div style={{textAlign:"center",padding:`${T.sp20}px 0`}}><div style={{color:T.blue,fontFamily:"'Bebas Neue',sans-serif",fontSize:T.xl,letterSpacing:2,marginBottom:T.sp10}}>Processing Frames</div><div style={{display:"flex",gap:T.sp6,justifyContent:"center"}}>{[0,1,2,3].map(i=><div key={i} style={{width:7,height:7,borderRadius:"50%",background:T.blue,animation:`dot 1.2s ${i*0.15}s infinite`}}/>)}</div></div>}
            {report&&(
              <div>
                <div style={{background:T.blueSoft,border:`1px solid ${T.blue}28`,borderRadius:T.r14,padding:T.sp16,marginBottom:T.sp14}}>
                  <div style={{display:"flex",gap:T.sp8,alignItems:"center",marginBottom:T.sp12}}><Icon name="cpu" size={14} color={T.blue}/><span style={{color:T.blue,fontSize:T.sm,fontWeight:700}}>AI Pre-Report</span></div>
                  <div style={{color:T.offwhite,fontSize:T.sm,lineHeight:1.75,whiteSpace:"pre-wrap",maxHeight:320,overflowY:"auto"}}>{report}</div>
                </div>
                <div style={{display:"flex",gap:T.sp8}}>
                  <Btn variant="outline" full>Edit Notes</Btn>
                  <Btn variant="primary" color={T.blue} full>Send to Client<Icon name="send" size={13} color="#000"/></Btn>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

// ─────────────────────────────────────────────────────────────────
// BROADCAST
// ─────────────────────────────────────────────────────────────────
const BroadcastScreen = ({onBack}) => {
  const [msg,setMsg]=useState("");
  const [audience,setAudience]=useState("all");
  const [sent,setSent]=useState(false);
  const [tab,setTab]=useState("compose");
  const [aiLoad,setAiLoad]=useState(false);

  const draft=async()=>{
    setAiLoad(true);
    const t=await callAI("You are a strength coach. Short broadcast tip, 2 sentences max. Evidence-based, direct. No emojis. No hollow filler phrases.","Monday training tip: consistency over peak performance days.").catch(()=>"");
    setMsg(t);setAiLoad(false);
  };

  const hist=[
    {msg:"Consistency beats intensity. One imperfect session beats zero perfect ones.",recipients:12,opens:9,replies:3,time:"Today, 06:00"},
    {msg:"Sleep is your most underrated training tool. Prioritize 7+ hours tonight.",recipients:12,opens:11,replies:5,time:"Sun, 21:30"},
  ];

  return (
    <div style={{padding:`0 0 ${T.sp32*2}px`}}>
      <div style={{padding:`${T.sp14}px ${T.sp20}px ${T.sp16}px`,borderBottom:`1px solid ${T.border}`}}>
        <button onClick={onBack} style={{background:"none",border:"none",cursor:"pointer",display:"flex",alignItems:"center",gap:T.sp6,marginBottom:T.sp14}}>
          <Icon name="arrowL" size={14} color={T.volt}/><span style={{color:T.volt,fontSize:T.sm,fontWeight:700}}>Back</span>
        </button>
        <div style={{color:T.gray,fontSize:T.xs,letterSpacing:1.6,textTransform:"uppercase",marginBottom:T.sp6}}>Community</div>
        <div style={{color:T.white,fontFamily:"'Bebas Neue',sans-serif",fontSize:T.disp,letterSpacing:1,lineHeight:0.95}}>BROAD<br/><span style={{color:T.purple}}>CAST</span></div>
      </div>

      <div style={{padding:`${T.sp12}px ${T.sp20}px`,display:"flex",gap:T.sp6,borderBottom:`1px solid ${T.border}`}}>
        {[["compose","Compose"],["history","History"]].map(([k,l])=>(
          <button key={k} onClick={()=>setTab(k)} style={{background:tab===k?T.purple:"none",border:tab===k?"none":`1px solid ${T.border}`,color:tab===k?"#fff":T.gray,borderRadius:T.r8,padding:`${T.sp6}px ${T.sp14}px`,fontSize:T.sm,fontWeight:700,cursor:"pointer"}}>{l}</button>
        ))}
      </div>

      <div style={{padding:`${T.sp16}px ${T.sp20}px`}}>
        {tab==="compose"&&!sent&&(
          <div>
            <div style={{color:T.gray,fontSize:T.xs,letterSpacing:1.4,textTransform:"uppercase",marginBottom:T.sp10}}>Audience</div>
            <div style={{display:"flex",gap:T.sp8,marginBottom:T.sp20}}>
              {[["all","All Clients",CLIENTS.length],["active","Active",3],["atrisk","At Risk",1]].map(([k,l,n])=>(
                <button key={k} onClick={()=>setAudience(k)} style={{flex:1,background:audience===k?`${T.purple}18`:T.surface,border:`1px solid ${audience===k?T.purple:T.border}`,color:audience===k?T.purple:T.gray,borderRadius:T.r10,padding:`${T.sp10}px ${T.sp4}px`,cursor:"pointer"}}>
                  <div style={{fontFamily:"'Bebas Neue',sans-serif",fontSize:T.xl}}>{n}</div>
                  <div style={{fontSize:T.xs,fontWeight:700,marginTop:T.sp2}}>{l}</div>
                </button>
              ))}
            </div>
            <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:T.sp10}}>
              <span style={{color:T.gray,fontSize:T.xs,letterSpacing:1.4,textTransform:"uppercase"}}>Message</span>
              <button onClick={draft} style={{background:"none",border:`1px solid ${T.border}`,borderRadius:T.r6,padding:`${T.sp4}px ${T.sp10}px`,cursor:"pointer",display:"flex",alignItems:"center",gap:T.sp6}}>
                <Icon name="cpu" size={11} color={T.purple}/>
                <span style={{color:T.purple,fontSize:T.xs,fontWeight:700}}>{aiLoad?"Drafting...":"AI Draft"}</span>
              </button>
            </div>
            <textarea value={msg} onChange={e=>setMsg(e.target.value)} placeholder="Write your broadcast..." rows={5} style={{width:"100%",background:T.surface,border:`1px solid ${T.border}`,borderRadius:T.r12,padding:T.sp14,color:T.white,fontSize:T.base,lineHeight:1.6,outline:"none",resize:"none",marginBottom:T.sp16}}/>
            <Btn variant="primary" color={T.purple} full onClick={()=>msg.trim()&&setSent(true)} disabled={!msg.trim()}>
              <Icon name="send" size={14} color="#fff"/>
              Broadcast to {audience==="all"?CLIENTS.length:audience==="active"?3:1} Clients
            </Btn>
          </div>
        )}
        {tab==="compose"&&sent&&(
          <div style={{textAlign:"center",padding:`${T.sp32*2}px ${T.sp20}px`}}>
            <div style={{width:56,height:56,borderRadius:"50%",background:`${T.green}18`,border:`2px solid ${T.green}`,display:"flex",alignItems:"center",justifyContent:"center",margin:"0 auto",marginBottom:T.sp16}}><Icon name="check" size={24} color={T.green}/></div>
            <div style={{color:T.white,fontFamily:"'Bebas Neue',sans-serif",fontSize:T.xxl,letterSpacing:2,marginBottom:T.sp8}}>SENT</div>
            <div style={{color:T.gray,fontSize:T.sm}}>Delivered to {audience==="all"?CLIENTS.length:audience==="active"?3:1} clients</div>
          </div>
        )}
        {tab==="history"&&hist.map((b,i)=>(
          <div key={i} style={{background:T.surface,border:`1px solid ${T.border}`,borderRadius:T.r14,padding:T.sp16,marginBottom:T.sp10}}>
            <div style={{color:T.white,fontSize:T.base,lineHeight:1.6,marginBottom:T.sp12}}>{b.msg}</div>
            <div style={{display:"flex",gap:T.sp20,marginBottom:T.sp8,paddingBottom:T.sp8,borderBottom:`1px solid ${T.border}`}}>
              <div style={{display:"flex",gap:T.sp6,alignItems:"center"}}><Icon name="send" size={11} color={T.gray}/><span style={{color:T.gray,fontSize:T.xs}}>{b.recipients} sent</span></div>
              <div style={{display:"flex",gap:T.sp6,alignItems:"center"}}><Icon name="eye" size={11} color={T.green}/><span style={{color:T.gray,fontSize:T.xs}}>{b.opens} opens</span></div>
              <div style={{display:"flex",gap:T.sp6,alignItems:"center"}}><Icon name="activity" size={11} color={T.purple}/><span style={{color:T.gray,fontSize:T.xs}}>{b.replies} replies</span></div>
            </div>
            <div style={{color:T.gray,fontSize:T.xs}}>{b.time}</div>
          </div>
        ))}
      </div>
    </div>
  );
};

// ─────────────────────────────────────────────────────────────────
// ATHLETE WORKOUT
// ─────────────────────────────────────────────────────────────────
const AthleteWorkout = () => {
  const [rpe,setRpe]=useState(8);
  const [weight,setWeight]=useState("185");
  const [reps,setReps]=useState("8");
  const [voiceOn,setVoiceOn]=useState(false);
  const [showSwap,setShowSwap]=useState(false);
  const [showRest,setShowRest]=useState(false);
  const [restTime,setRestTime]=useState(90);
  const [restReason,setRestReason]=useState("");
  const [swaps,setSwaps]=useState(null);
  const [swapLoad,setSwapLoad]=useState(false);

  useEffect(()=>{
    if(!showRest||restTime<=0){if(restTime<=0)setShowRest(false);return;}
    const id=setTimeout(()=>setRestTime(t=>t-1),1000);
    return()=>clearTimeout(id);
  },[showRest,restTime]);

  const logSet=()=>{
    let s=90,r="Standard 90s rest";
    if(rpe>=9){s=180;r="RPE 9–10 — 3 min rest for full ATP recovery";}
    else if(rpe>=8){s=120;r="RPE 8 — extra 30s for nervous system recovery";}
    setRestTime(s);setRestReason(r);setShowRest(true);
  };

  const findSwaps=async()=>{
    setSwapLoad(true);
    const t=await callAI("You are VOLT AI. Suggest 3 biomechanically equivalent swaps for bench press. Each: name, rationale, equipment needed. Clinical, numbered.","Bench unavailable. Equipment: dumbbells, cables, smith machine, dip bars. Intent: chest hypertrophy, 3×8 moderate-heavy.").catch(()=>"Unavailable.");
    setSwaps(t);setSwapLoad(false);
  };

  const fmt=s=>`${Math.floor(s/60)}:${String(s%60).padStart(2,"0")}`;

  return (
    <div style={{padding:`0 0 ${T.sp32*2}px`}}>
      <div style={{padding:`${T.sp14}px ${T.sp20}px ${T.sp16}px`,borderBottom:`1px solid ${T.border}`}}>
        <div style={{display:"flex",justifyContent:"space-between",alignItems:"center"}}>
          <div>
            <div style={{color:T.gray,fontSize:T.xs,letterSpacing:1.4,textTransform:"uppercase",marginBottom:T.sp4}}>Push Day A — Ex 1 / 6</div>
            <div style={{color:T.white,fontFamily:"'Bebas Neue',sans-serif",fontSize:T.xl,letterSpacing:0.5}}>Barbell Bench Press</div>
          </div>
          <div style={{background:T.surface,border:`1px solid ${T.border}`,borderRadius:T.r10,padding:`${T.sp8}px ${T.sp12}px`,textAlign:"center"}}>
            <div style={{color:T.volt,fontFamily:"'Bebas Neue',sans-serif",fontSize:T.xxl,letterSpacing:1,lineHeight:1}}>38:22</div>
            <div style={{color:T.gray,fontSize:T.xs,marginTop:T.sp2}}>Elapsed</div>
          </div>
        </div>
      </div>

      <div style={{padding:`${T.sp16}px ${T.sp20}px`}}>
        {/* Target */}
        <div style={{background:`linear-gradient(135deg,#0d1800,#101f00)`,border:`1px solid ${T.volt}22`,borderRadius:T.r12,padding:T.sp14,marginBottom:T.sp14,display:"flex",justifyContent:"space-between",alignItems:"center"}}>
          <div>
            <Badge color={T.volt}>Target</Badge>
            <div style={{color:T.volt,fontFamily:"'Bebas Neue',sans-serif",fontSize:T.xxl,letterSpacing:0.5,marginTop:T.sp4}}>3 × 8 @ 185 lbs</div>
            <div style={{color:T.gray,fontSize:T.sm,marginTop:T.sp2}}>Previous best: 175 lbs × 8 — load increase ready</div>
          </div>
          <button onClick={()=>{setShowSwap(true);findSwaps();}} style={{background:T.blueSoft,border:`1px solid ${T.blue}38`,borderRadius:T.r8,padding:`${T.sp8}px ${T.sp12}px`,cursor:"pointer",display:"flex",alignItems:"center",gap:T.sp6}}>
            <Icon name="swap" size={13} color={T.blue}/>
            <span style={{color:T.blue,fontSize:T.sm,fontWeight:700}}>Swap</span>
          </button>
        </div>

        {/* Voice Logger */}
        <button onClick={()=>setVoiceOn(v=>!v)} style={{width:"100%",background:voiceOn?`${T.red}12`:T.surface,border:`1px solid ${voiceOn?T.red:T.border}`,borderRadius:T.r12,padding:T.sp14,cursor:"pointer",display:"flex",gap:T.sp12,alignItems:"center",marginBottom:T.sp14}}>
          <div style={{width:40,height:40,borderRadius:"50%",background:voiceOn?T.red:T.purple,display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0,animation:voiceOn?"pulse 1.5s infinite":"none"}}>
            <Icon name="mic" size={18} color="#fff"/>
          </div>
          <div style={{textAlign:"left",flex:1}}>
            <div style={{color:voiceOn?T.red:T.white,fontSize:T.base,fontWeight:700}}>{voiceOn?"Listening...":"Voice Log Set"}</div>
            <div style={{color:T.gray,fontSize:T.sm,marginTop:T.sp2}}>{voiceOn?`"I just did ${reps} reps at ${weight} pounds"`:"Tap and speak naturally"}</div>
          </div>
          {voiceOn&&<Badge color={T.red}>Live</Badge>}
        </button>

        {/* Manual logger */}
        <div style={{color:T.gray,fontSize:T.xs,letterSpacing:1.4,textTransform:"uppercase",marginBottom:T.sp10}}>Log Set 1</div>
        <div style={{background:T.surface,border:`1px solid ${T.border}`,borderRadius:T.r14,padding:T.sp16,marginBottom:T.sp14}}>
          <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:T.sp10,marginBottom:T.sp14}}>
            {[["Weight (lbs)","weight",weight,setWeight],["Reps","reps",reps,setReps]].map(([l,k,v,fn])=>(
              <div key={k}>
                <div style={{color:T.gray,fontSize:T.xs,letterSpacing:1.2,textTransform:"uppercase",marginBottom:T.sp6}}>{l}</div>
                <input value={v} onChange={e=>fn(e.target.value)} style={{width:"100%",background:T.surfaceB,border:`1px solid ${T.border}`,borderRadius:T.r8,padding:T.sp10,color:T.white,fontSize:T.xxl,fontFamily:"'Bebas Neue',sans-serif",textAlign:"center",outline:"none"}}/>
              </div>
            ))}
          </div>
          <div style={{marginBottom:T.sp14}}>
            <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:T.sp8}}>
              <span style={{color:T.gray,fontSize:T.xs,letterSpacing:1.2,textTransform:"uppercase"}}>Effort (RPE)</span>
              <span style={{color:rpe>=9?T.red:rpe>=8?T.amber:T.green,fontFamily:"'Bebas Neue',sans-serif",fontSize:T.xxl}}>{rpe}<span style={{fontSize:T.sm,color:T.gray}}>/10</span></span>
            </div>
            <input type="range" min={1} max={10} value={rpe} onChange={e=>setRpe(Number(e.target.value))} style={{width:"100%",accentColor:rpe>=9?T.red:rpe>=8?T.amber:T.green}}/>
            <div style={{display:"flex",justifyContent:"space-between",marginTop:T.sp4}}>
              <span style={{color:T.gray,fontSize:T.xs}}>Easy</span>
              <span style={{color:T.gray,fontSize:T.xs}}>Max effort</span>
            </div>
          </div>
          <Btn variant="primary" full onClick={logSet}><Icon name="check" size={14} color="#000"/>Complete Set</Btn>
        </div>
      </div>

      {/* Smart Rest Modal */}
      {showRest&&(
        <div style={{position:"fixed",inset:0,background:"rgba(0,0,0,0.9)",backdropFilter:"blur(16px)",display:"flex",alignItems:"center",justifyContent:"center",zIndex:1000,padding:T.sp20}}>
          <div style={{background:T.surface,border:`2px solid ${T.volt}`,borderRadius:T.r20,padding:T.sp24,maxWidth:320,width:"100%",textAlign:"center"}}>
            <Badge color={T.volt}>Smart Rest</Badge>
            <div style={{color:T.white,fontFamily:"'Bebas Neue',sans-serif",fontSize:72,letterSpacing:2,lineHeight:1,margin:`${T.sp16}px 0 ${T.sp8}px`}}>{fmt(restTime)}</div>
            <div style={{color:T.voltDim,fontSize:T.sm,lineHeight:1.5,marginBottom:T.sp20}}>{restReason}</div>
            <ProgressBar value={(1-restTime/(rpe>=9?180:rpe>=8?120:90))*100} height={4}/>
            <div style={{display:"flex",gap:T.sp8,marginTop:T.sp20}}>
              <Btn variant="outline" onClick={()=>setRestTime(t=>t+30)} full>+30s</Btn>
              <Btn variant="primary" full onClick={()=>setShowRest(false)}>Skip Rest</Btn>
            </div>
          </div>
        </div>
      )}

      {/* Swap Modal */}
      {showSwap&&(
        <div style={{position:"fixed",inset:0,background:"rgba(0,0,0,0.9)",backdropFilter:"blur(16px)",display:"flex",alignItems:"center",justifyContent:"center",zIndex:1000,padding:T.sp20}}>
          <div style={{background:T.surface,border:`2px solid ${T.blue}`,borderRadius:T.r20,padding:T.sp20,maxWidth:400,width:"100%",maxHeight:"80vh",overflowY:"auto"}}>
            <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:T.sp16}}>
              <div style={{display:"flex",gap:T.sp8,alignItems:"center"}}><Icon name="swap" size={16} color={T.blue}/><span style={{color:T.white,fontSize:T.base,fontWeight:700}}>Equipment Swap</span></div>
              <button onClick={()=>{setShowSwap(false);setSwaps(null);}} style={{background:"none",border:"none",cursor:"pointer"}}><Icon name="close" size={16} color={T.gray}/></button>
            </div>
            <div style={{color:T.gray,fontSize:T.sm,marginBottom:T.sp14,lineHeight:1.5}}>Bench press is unavailable. Finding biomechanically equivalent alternatives based on available equipment and trainer intent.</div>
            {swapLoad&&<div style={{textAlign:"center",padding:`${T.sp20}px 0`,display:"flex",gap:T.sp6,justifyContent:"center"}}>{[0,1,2].map(i=><div key={i} style={{width:7,height:7,borderRadius:"50%",background:T.blue,animation:`dot 1.2s ${i*0.15}s infinite`}}/>)}</div>}
            {swaps&&<div style={{background:T.blueSoft,border:`1px solid ${T.blue}28`,borderRadius:T.r10,padding:T.sp14,color:T.offwhite,fontSize:T.sm,lineHeight:1.75,whiteSpace:"pre-wrap"}}>{swaps}</div>}
          </div>
        </div>
      )}
    </div>
  );
};

// ─────────────────────────────────────────────────────────────────
// APP SHELL
// ─────────────────────────────────────────────────────────────────
export default function App() {
  const [mode,setMode]=useState("trainer");
  const [screen,setScreen]=useState("command");
  const [client,setClient]=useState(null);

  const NAV=[
    {id:"command",icon:"home",    label:"Center"},
    {id:"roster", icon:"users",   label:"Roster"},
    {id:"formaudit",icon:"video", label:"Form"},
    {id:"broadcast",icon:"mail",  label:"Cast"},
  ];

  return (
    <>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Bebas+Neue&family=DM+Sans:wght@400;600;700&display=swap');
        *,*::before,*::after{box-sizing:border-box;margin:0;padding:0;}
        html,body{background:#07070A;}
        ::-webkit-scrollbar{display:none;}
        input,button,textarea{font-family:'DM Sans',sans-serif;}
        input::placeholder,textarea::placeholder{color:#6B6B7A;}
        input[type="range"]{-webkit-appearance:none;appearance:none;height:3px;background:#1E1E28;border-radius:2px;outline:none;cursor:pointer;}
        input[type="range"]::-webkit-slider-thumb{-webkit-appearance:none;appearance:none;width:20px;height:20px;border-radius:50%;background:#C8FF00;cursor:pointer;border:2px solid #07070A;}
        @keyframes dot{0%,80%,100%{transform:scale(0.6);opacity:0.3}40%{transform:scale(1);opacity:1}}
        @keyframes pulse{0%,100%{box-shadow:0 0 0 0 rgba(255,63,63,0.4)}50%{box-shadow:0 0 0 8px rgba(255,63,63,0)}}
        @keyframes fadeIn{from{opacity:0;transform:translateY(4px)}to{opacity:1;transform:translateY(0)}}
        button:focus-visible{outline:2px solid #C8FF00;outline-offset:2px;}
      `}</style>

      <div style={{background:T.bg,minHeight:"100vh",maxWidth:430,margin:"0 auto",fontFamily:"'DM Sans',sans-serif",color:T.white,overflowX:"hidden",animation:"fadeIn 0.2s ease"}}>

        {/* Topbar */}
        <header style={{position:"sticky",top:0,zIndex:100,background:`${T.bg}f0`,backdropFilter:"blur(20px)",borderBottom:`1px solid ${T.border}`,padding:`${T.sp10}px ${T.sp20}px`,display:"flex",alignItems:"center",justifyContent:"space-between"}}>
          <div style={{fontFamily:"'Bebas Neue',sans-serif",fontSize:20,letterSpacing:5,lineHeight:1}}>
            <span style={{color:T.volt}}>VOLT</span><span style={{color:T.white}}>AI</span>
          </div>
          <div style={{background:T.surface,border:`1px solid ${T.border}`,borderRadius:T.r20,padding:2,display:"flex"}}>
            {["trainer","athlete"].map(m=>(
              <button key={m} onClick={()=>{setMode(m);setScreen(m==="trainer"?"command":"workout");setClient(null);}} style={{background:mode===m?T.volt:"transparent",border:"none",borderRadius:T.r16,padding:`${T.sp6}px ${T.sp14}px`,color:mode===m?"#000":T.gray,fontSize:T.xs,fontWeight:700,cursor:"pointer",textTransform:"uppercase",letterSpacing:0.8,transition:"all 0.15s"}}>{m}</button>
            ))}
          </div>
        </header>

        <main style={{overflowY:"auto"}}>
          {mode==="trainer"&&<>
            {screen==="command"   &&<CommandCenter   onClient={c=>{setClient(c);setScreen("client");}} onNav={s=>setScreen(s)}/>}
            {screen==="roster"    &&<RosterScreen    onClient={c=>{setClient(c);setScreen("client");}} onAdd={()=>setScreen("add")}/>}
            {screen==="client"    &&client&&<ClientDetail  client={client} onBack={()=>setScreen("command")} onPlanManager={c=>{setClient(c);setScreen("plan");}}/>}
            {screen==="plan"      &&client&&<PlanManager   client={client} onBack={()=>setScreen("client")}/>}
            {screen==="formaudit" &&<FormAudit  onBack={()=>setScreen("command")}/>}
            {screen==="broadcast" &&<BroadcastScreen onBack={()=>setScreen("command")}/>}
            {screen==="add"       &&<div style={{padding:T.sp20}}>
              <button onClick={()=>setScreen("command")} style={{background:"none",border:"none",cursor:"pointer",display:"flex",alignItems:"center",gap:T.sp6,marginBottom:T.sp16}}><Icon name="arrowL" size={14} color={T.volt}/><span style={{color:T.volt,fontSize:T.sm,fontWeight:700}}>Back</span></button>
              <div style={{color:T.white,fontFamily:"'Bebas Neue',sans-serif",fontSize:T.xxl,marginBottom:T.sp10}}>Add Client</div>
              <div style={{color:T.gray,fontSize:T.sm,lineHeight:1.8}}>8-step onboarding: Profile information → Training goal → Experience and injury history → Validated assessments (NASM OPT, FMS, PAR-Q+, Y-Balance, ROM, Adaptive) → Program template selection → AI plan generation → Review → Push to client app.</div>
            </div>}
          </>}
          {mode==="athlete"&&<AthleteWorkout/>}
        </main>

        {/* Bottom Nav */}
        {mode==="trainer"&&!["client","plan"].includes(screen)&&(
          <nav style={{position:"fixed",bottom:0,left:"50%",transform:"translateX(-50%)",width:"100%",maxWidth:430,background:`${T.bg}f0`,backdropFilter:"blur(20px)",borderTop:`1px solid ${T.border}`,display:"flex",padding:`${T.sp8}px 0 ${T.sp20}px`,zIndex:200}}>
            {NAV.map(n=>(
              <button key={n.id} onClick={()=>setScreen(n.id)} style={{flex:1,background:"none",border:"none",display:"flex",flexDirection:"column",alignItems:"center",gap:T.sp4,cursor:"pointer",padding:`${T.sp4}px 0`}}>
                <Icon name={n.icon} size={20} color={screen===n.id?T.volt:T.grayDim}/>
                <span style={{fontSize:9,fontWeight:700,color:screen===n.id?T.volt:T.grayDim,letterSpacing:0.5,textTransform:"uppercase"}}>{n.label}</span>
              </button>
            ))}
          </nav>
        )}
      </div>
    </>
  );
}
