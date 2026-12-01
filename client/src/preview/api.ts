// Browser-only fixtures. Never import this module into the production entrypoint.
export type PreviewRole = "athlete" | "coach" | "affiliate" | "landing";
const key = "aithos-pages-preview-v1";
export function readRole(): PreviewRole {
  const role = sessionStorage.getItem(key + ":role");
  return role === "coach" || role === "affiliate" || role === "landing" ? role : "athlete";
}
export function selectRole(role: PreviewRole) {
  sessionStorage.setItem(key + ":role", role);
  location.hash = role === "coach" ? "/coach" : role === "affiliate" ? "/affiliate" : role === "landing" ? "/landing" : "/";
  location.reload();
}
const day = (ago = 0) => new Date(Date.now() - ago * 86400000).toISOString().slice(0, 10);
const now = new Date().toISOString();
const exercises = [
  { id: 1, name: "Back Squat", muscleGroup: "Quadriceps", sets: 4, reps: 6 },
  { id: 2, name: "Bench Press", muscleGroup: "Chest", sets: 3, reps: 8 },
  { id: 3, name: "Romanian Deadlift", muscleGroup: "Hamstrings", sets: 3, reps: 10 },
];
let prefs: Record<string, string> = {skinPreference:"signature",themePreference:"dark"};
try { prefs = {...prefs, ...JSON.parse(sessionStorage.getItem(key + ":prefs") || "{}")}; } catch {}
let meals = [{ id: 1, mealType:"breakfast", foodName:"Greek yogurt and oats", calories:430,proteinG:32,carbsG:52,fatG:10 }, {id:2,mealType:"lunch",foodName:"Chicken and rice bowl",calories:610,proteinG:48,carbsG:70,fatG:16}];
let hydration = [{id:1,amountMl:500},{id:2,amountMl:750}];
let supplements = [{id:1,name:"Creatine monohydrate",dose:"5 g",takenToday:false}];
const data: Record<string, unknown> = {
  "/api/tenant": null,
  "/api/coach/branding": null,
  "/api/profile": {id:1,userId:"preview-athlete",name:"Demo Athlete",onboardingCompleted:true},
  "/api/coach/profile": {userId:"preview-coach",onboardingComplete:true,businessName:"Demo Training",displayName:"Demo Coach"},
  "/api/affiliate/feature-flag": {enabled:true},
  "/api/inbox/unread-count": {count:0},
  "/api/recovery/today": {context:{readiness:82,readinessLevel:"high",hrv:68,sleep:7.5}},
  "/api/biometrics/me": Array.from({length:14},(_,i)=>({recordedDate:day(i),hrvMs:68-i%5*3,restingHrBpm:58+i%3})),
  "/api/dashboard": {activeProgram:{id:1,currentWeek:3,currentDay:2},program:{id:1,name:"Full Body Strength"},todayExercises:exercises,recentWorkouts:[{id:1,completedAt:new Date(Date.now()-86400000).toISOString(),name:"Full Body Strength"}],totalWorkouts:18},
  "/api/adherence": {totalWorkouts:18,currentStreak:3,completionRate:86},
  "/api/daily-synthesis": {headline:"Sample recovery and training data for visual review.",training:{note:"Demo: today's session is ready."}},
  "/api/nutrition/targets": {standard:{calories:2400,proteinG:180,carbsG:260,fatG:73}},
  "/api/sleep/summary": {latest:{durationHours:7.5,score:86}},
  "/api/analytics/overview": {strengthCurves:{squat:{exerciseName:"Back Squat",bestE1rm:245,dataPoints:[{date:day(21),e1rm:205},{date:day(14),e1rm:220},{date:day(7),e1rm:232},{date:day(),e1rm:245}]}}},
  "/api/volume-analytics": {currentWeek:{chest:8,back:12},targets:{chest:{min:8,max:14,label:"Chest"},back:{min:10,max:16,label:"Back"}}},
  "/api/personal-records": [{exercise:{name:"Back Squat"},best1RM:{weight:245,date:day()}}],
  "/api/body-composition": [{recordedDate:day(14),weightLb:185,bodyFatPercent:21,leanMassLb:146},{recordedDate:day(),weightLb:183,bodyFatPercent:20,leanMassLb:146.4}],
  "/api/nutrition/micros": {coverage:{withMicroData:0},items:[]},
  "/api/programs": [{id:1,name:"Full Body Strength",description:"Preview training plan"}],
  "/api/exercises": exercises,
  "/api/coach/briefing": {id:1,body:"Demo: review your roster and upcoming training sessions.",briefingDate:day(),generatedAt:now},
  "/api/coach/clients": [{clientUserId:"demo-client-1",displayName:"Demo Client",totalWorkouts:18,lastWorkout:now,joinedAt:day(30)}],
  "/api/coach/alerts": [], "/api/coach/sessions": [], "/api/coach/churn-risk": [],
  "/api/coach/state-machine/transitions": [], "/api/coach/progression/suggestions": [],
  "/api/coach/wearable-sync-status": {failing:[]},
  "/api/coach/kpis": {activeClients:1,activeCap:10,totalClients:1,mrrCents:0,billingTier:"solo",retention30Pct:100,retention60Pct:100,retention90Pct:100,sessionsLast7Days:3,weeklySessionTarget:5,weeklySessionUtilizationPct:60,churnRate30Pct:0,churnRate90Pct:0,churnTrend30:[],arpaCents:0,grossMarginPct:0,ltvCents:0},
};
const json = (body: unknown,status=200) => new Response(JSON.stringify(body),{status,headers:{"Content-Type":"application/json"}});
export function installPreviewApi() {
  const original = window.fetch.bind(window);
  window.fetch = async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input), location.href);
    const method = (init?.method || (input instanceof Request ? input.method : "GET")).toUpperCase();
    // Preview must never call live APIs, even if a component uses an absolute URL.
    if (url.origin !== location.origin) return json({message:"External requests disabled in preview"},503);
    const p = url.pathname;
    if (!p.startsWith("/api/") && !p.startsWith(import.meta.env.BASE_URL + "api/")) return method === "GET" ? original(input,init) : json({message:"Preview is isolated"},503);
    const path = p.startsWith("/api/") ? p : p.slice(import.meta.env.BASE_URL.length - 1);
    if (method === "GET") {
      if (path === "/api/auth/user") return readRole() === "landing" ? json(null,401) : json({id:"preview-"+readRole(),email:"demo@example.invalid",firstName:"Demo",lastName:readRole(),profileImageUrl:null,createdAt:now,updatedAt:now});
      if (path === "/api/me/role") return json({role:readRole()});
      if (path === "/api/me/preferences") return json(prefs);
      if (path === "/api/nutrition-logs") return json(meals);
      if (path === "/api/supplements") return json(supplements);
      if (path === "/api/hydration") return json({entries:hydration,totalMl:hydration.reduce((s,x)=>s+x.amountMl,0),goalMl:2500});
      if (Object.prototype.hasOwnProperty.call(data,path)) return json(data[path]);
      return json({message:"This endpoint is not available in the static preview"},501);
    }
    const body = typeof init?.body === "string" ? (()=>{try{return JSON.parse(init.body)}catch{return {}}})() : {};
    if (path === "/api/me/preferences" && method === "PATCH") {
      prefs = {...prefs,...body}; sessionStorage.setItem(key+":prefs",JSON.stringify(prefs)); return json(prefs);
    }
    if (path === "/api/hydration" && method === "POST") {const row={id:Date.now(),amountMl:Number(body.amountMl)||0};hydration.push(row);return json(row);}
    if (path === "/api/nutrition-logs" && method === "POST") {const row={...body,id:Date.now()};meals.push(row);return json(row);}
    if (path === "/api/supplements" && method === "POST") {const row={...body,id:Date.now(),takenToday:false};supplements.push(row);return json(row);}
    if (/^\/api\/supplements\/\d+\/log$/.test(path) && method==="POST"){const row=supplements.find(x=>x.id===Number(path.split("/")[3]));if(row)row.takenToday=true;return json(row??null);}
    if (method === "DELETE") {
      const m=path.match(/^\/api\/(nutrition-logs|hydration|supplements)\/(\d+)$/);
      if(m){const id=Number(m[2]);if(m[1]==="nutrition-logs")meals=meals.filter(x=>x.id!==id);if(m[1]==="hydration")hydration=hydration.filter(x=>x.id!==id);if(m[1]==="supplements")supplements=supplements.filter(x=>x.id!==id);return json({ok:true});}
    }
    if (path === "/api/affiliate/resolve") return json({ok:true});
    return json({message:"Preview only: this action requires a live backend"},501);
  };
  // Direct authentication links would otherwise navigate away from the preview.
  document.addEventListener("click", e => {
    const a=(e.target as Element | null)?.closest?.("a[href]");
    if (!a) return;
    const u=new URL(a.getAttribute("href")!,location.href);
    if(u.pathname.startsWith("/api/") || (u.origin!==location.origin && /stripe|aithos\.fit/.test(u.hostname))){e.preventDefault();alert("Development preview: live sign-in and payments are disabled.");}
  }, true);
}
