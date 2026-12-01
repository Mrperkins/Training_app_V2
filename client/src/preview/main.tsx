import { createRoot } from "react-dom/client";
import { Router } from "wouter";
import { useHashLocation } from "wouter/use-hash-location";
import { useState } from "react";
import "../index.css";
import { installPreviewApi, selectRole, readRole, resetPreviewState, type PreviewRole } from "./api";

installPreviewApi();
function PreviewControls(){
  const [open,setOpen]=useState(false);
  const roles: [PreviewRole,string][]=[["athlete","Athlete"],["coach","Trainer"],["landing","Landing"],["affiliate","Affiliate"]];
  return <div style={{position:"fixed",top:"max(6px, env(safe-area-inset-top))",right:8,zIndex:2147483647,font:"12px system-ui",color:"#fff",background:"#252525",border:"1px solid #999",borderRadius:8,padding:6,maxWidth:240}}>
    <button data-testid="preview-toggle" onClick={()=>setOpen(!open)} style={{background:"transparent",color:"#fff",border:0,cursor:"pointer"}}>PREVIEW · {readRole()} {open?"−":"+"}</button>
    {open && <div><p style={{margin:"8px 4px"}}>Sample data, full catalog. Workouts you log stay for this tab. No live accounts, AI or payments.</p>{roles.map(([role,label])=><button key={role} data-testid={"preview-"+role} style={{margin:3,padding:"6px 9px",borderRadius:4,color:"#111",background:"#eee"}} onClick={()=>selectRole(role)}>{label}</button>)}<button data-testid="preview-reset" style={{margin:3,padding:"6px 9px",borderRadius:4,color:"#fff",background:"transparent",border:"1px solid #777"}} onClick={()=>{resetPreviewState();location.reload();}}>Reset demo data</button></div>}
  </div>;
}
async function boot(){
  const {default:App}=await import("../App");
  createRoot(document.getElementById("root")!).render(<Router hook={useHashLocation}><App/><PreviewControls/></Router>);
}
void boot().catch(e=>{const root=document.getElementById("root");if(root)root.textContent="Preview could not load: "+String(e);});
