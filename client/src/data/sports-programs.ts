/**
 * Sport-specific training program catalog.
 *
 * Each Sport defines a multi-phase macrocycle (Off-Season → Pre-Season →
 * In-Season) with day-by-day exercises, baseline tests with athlete-level
 * benchmarks, and biometric autoregulation guidance. Consumed by the
 * /sports page to render Hub → Detail → Workout flows. Pure static data —
 * no I/O. Sourced from the user-supplied design doc; design intent is to
 * keep it co-located so coaches/athletes get an instant offline experience.
 */

export type SportLevel = { l: string; v: number | string };

export type SportTest = {
  id: string;
  name: string;
  unit: string;
  // 'higher' = bigger value is better (vert jump); 'lower' = smaller is
  // better (40-yard dash). Kept as a wide string so TS literal-widening
  // in the static data below doesn't fight us at the const declaration.
  direction: string;
  levels: SportLevel[];
  protocol: string;
  why: string;
};

export type SportExercise = {
  name: string;
  sets: number;
  reps: string;
  /** Rest in seconds. 0 means no rest / not applicable (e.g. Rest day). */
  rest: number;
  cue: string;
};

export type SportDay = {
  /** Three-letter day abbreviation (Mon, Tue, …). */
  day: string;
  /** Strength | Conditioning | Recovery | Rest — left as string since the
   *  source data occasionally uses bespoke labels per sport. */
  type: string;
  /** Human-readable session label (e.g. "Lower Power"). */
  label: string;
  exercises: SportExercise[];
};

export type SportPhase = {
  name: string;
  weeks: string;
  color: string;
  goal: string;
  days: SportDay[];
  recovery: string;
  retest: string;
};

export type Sport = {
  id: string;
  name: string;
  abbr: string;
  color: string;
  tag: string;
  qualities: string[];
  biometricFocus: string;
  baselineTests: SportTest[];
  phases: SportPhase[];
};

export const SPORTS: Sport[] = [
// ─── GEMINI EXPANDED: FULL MACROCYCLES ────────────────────────
{
id:"football", name:"American Football", abbr:"FB", color:"#FF9F0A",
tag:"ATP-PC dominant · 3-7s explosive plays",
qualities:["Explosive power","Linear speed","Contact resilience"],
biometricFocus:"Track morning HRV. If baseline drops >10%, reduce primary lift volume by 1 set and cap intensity at RPE 7.",
baselineTests:[
{id:"dash40",name:"40-Yard Dash",unit:"seconds",direction:"lower",
levels:[{l:"Elite",v:4.3},{l:"Advanced",v:4.5},{l:"Inter.",v:4.7},{l:"Beginner",v:5.0}],
protocol:"Sprint 40 yards from a 3-point stance. Start timer on first movement. 2 attempts, best time.",
why:"Primary scout metric. Predicts first-step quickness and skill position value at every level."},
{id:"vertjump",name:"Vertical Jump",unit:"inches",direction:"higher",
levels:[{l:"Elite",v:36},{l:"Advanced",v:30},{l:"Inter.",v:24},{l:"Beginner",v:18}],
protocol:"Stand sideways to wall. Mark standing reach. Jump and touch as high as possible. 3 attempts.",
why:"Explosive lower body power. Predicts first-step acceleration and contact explosiveness."},
{id:"broadjump",name:"Broad Jump",unit:"feet",direction:"higher",
levels:[{l:"Elite",v:9.5},{l:"Advanced",v:8.5},{l:"Inter.",v:7.5},{l:"Beginner",v:6.5}],
protocol:"Counter-movement jump forward. Measure from line to nearest heel. 3 attempts.",
why:"Horizontal power - predicts sprint acceleration better than vertical jump alone."},
],
phases:[
{name:"Off-Season Base",weeks:"Wks 1-6",color:"#0A84FF",
goal:"Max strength base. High volume, sub-maximal intensity. Build the armor.",
days:[
{day:"Mon",type:"Strength",label:"Lower Power",exercises:[
{name:"Trap Bar Deadlift",sets:4,reps:"4",rest:180,cue:"Push floor away. Full lockout. RPE 7.5."},
{name:"Box Squat",sets:4,reps:"4",rest:150,cue:"Sit back onto box. Pause 1 second. Explode up."},
{name:"Romanian Deadlift",sets:3,reps:"8",rest:90,cue:"Hinge at hip. 3-second eccentric."},
{name:"Glute Bridge",sets:3,reps:"12",rest:60,cue:"Squeeze hard at the top for 1 second."},
]},
{day:"Tue",type:"Recovery",label:"Mobility",exercises:[
{name:"Hip Flexor Stretch",sets:3,reps:"60s ea",rest:0,cue:"Posterior pelvic tilt - flatten lower back."},
{name:"T-Spine Rotation",sets:2,reps:"10 ea",rest:0,cue:"Keep hips still. Rotate only the ribcage."},
{name:"Foam Roll Full Body",sets:1,reps:"10 min",rest:0,cue:"Focus on IT bands and lats."},
]},
{day:"Wed",type:"Strength",label:"Upper Armor",exercises:[
{name:"Bench Press",sets:5,reps:"4",rest:180,cue:"Arch and retract scapulae. RPE 8."},
{name:"Weighted Pull-Up",sets:4,reps:"4",rest:150,cue:"Dead hang start. Chin clears bar."},
{name:"DB Row",sets:3,reps:"10 ea",rest:90,cue:"Elbow drives back - not up. Squeeze at top."},
{name:"Neck Harness",sets:4,reps:"15 ea",rest:60,cue:"Concussion prevention. Non-negotiable."},
]},
{day:"Thu",type:"Conditioning",label:"Sprint Mechanics",exercises:[
{name:"Falling Starts",sets:6,reps:"15m",rest:90,cue:"Lean until you fall - then run. Drive phase."},
{name:"Sled Push",sets:5,reps:"20m",rest:90,cue:"Heavy load. Keep spine rigid."},
{name:"40-Yard Build-Up",sets:4,reps:"40 yds",rest:120,cue:"60% → 80% → 95% → 100%."},
]},
{day:"Fri",type:"Strength",label:"Olympic & Core",exercises:[
{name:"Power Clean",sets:5,reps:"3",rest:180,cue:"Triple extension - hip, knee, ankle. RPE 7."},
{name:"Push Press",sets:4,reps:"4",rest:150,cue:"Dip and drive from legs. Lock arms overhead."},
{name:"Pallof Press",sets:3,reps:"10 ea",rest:60,cue:"Resist rotation. Core stays totally rigid."},
]},
{day:"Sat",type:"Conditioning",label:"Speed Day",exercises:[
{name:"40-Yard Sprint",sets:6,reps:"Max",rest:240,cue:"Full recovery between reps. Track velocity."},
{name:"Pro Agility (5-10-5)",sets:4,reps:"Max",rest:180,cue:"Low COD. Push hard off each cut."},
]},
{day:"Sun",type:"Rest",label:"Full Rest",exercises:[{name:"Full Rest",sets:0,reps:"",rest:0,cue:"Sleep 8-9h. Eat +300 caloric surplus."}]},
],
recovery:"Daily: 10 min mobility. Weekly: 1 contrast bath. Eat +300 caloric surplus.",
retest:"Test 40-yard dash and vertical jump at end of Week 6.",
},
{name:"Pre-Season Power",weeks:"Wks 7-12",color:"#FF9F0A",
goal:"Convert strength into explosive power. Rate of force development (RFD) focus.",
days:[
{day:"Mon",type:"Strength",label:"Max Lower",exercises:[
{name:"Box Squat",sets:5,reps:"2",rest:240,cue:"85-90% 1RM. Maximum intent every rep."},
{name:"Depth Jump",sets:4,reps:"4",rest:180,cue:"Step off 18in box - touch and explode immediately."},
{name:"Nordic Curl",sets:3,reps:"5",rest:90,cue:"Eccentric only. 4-second descent."},
]},
{day:"Tue",type:"Conditioning",label:"COD / Position Work",exercises:[
{name:"L-Drill",sets:6,reps:"Max",rest:180,cue:"NFL combine standard. Touch each cone."},
{name:"Position Specific Drills",sets:1,reps:"20 min",rest:0,cue:"Routes, drops, or block shedding."},
]},
{day:"Wed",type:"Strength",label:"Explosive Upper",exercises:[
{name:"Floor Press",sets:5,reps:"3",rest:180,cue:"Full dead stop each rep. Explode up."},
{name:"Explosive Push-Up",sets:4,reps:"6",rest:120,cue:"Hands leave the floor. Reset completely."},
{name:"Band Pull-Apart",sets:3,reps:"20",rest:45,cue:"Full stretch at end range."},
]},
{day:"Thu",type:"Recovery",label:"Active Recovery",exercises:[
{name:"Assault Bike Zone 1",sets:1,reps:"15 min",rest:0,cue:"Flush legs. Heart rate below 130."},
]},
{day:"Fri",type:"Strength",label:"Olympic + Transfer",exercises:[
{name:"Hang Clean",sets:5,reps:"3",rest:180,cue:"Build to heavy triple."},
{name:"Sled Push",sets:6,reps:"20m",rest:90,cue:"Game weight simulation. Drive phase."},
{name:"Ab Wheel",sets:3,reps:"8",rest:60,cue:"Full extension. Anti-extension stability."},
]},
{day:"Sat",type:"Conditioning",label:"Game Speed Sim",exercises:[
{name:"Sprint Intervals",sets:10,reps:"30 yds",rest:40,cue:"Simulate play clock rest intervals."},
]},
{day:"Sun",type:"Rest",label:"Full Rest",exercises:[{name:"Full Rest",sets:0,reps:"",rest:0,cue:""}]},
],
recovery:"Ice joints within 30 min of training. Deload volume 40% every 4th week.",
retest:"Full baseline battery at Week 12.",
},
{name:"In-Season MED",weeks:"Wks 13-28",color:"#30D158",
goal:"Maintain power output. Mitigate injury. Minimum effective dose (MED).",
days:[
{day:"Mon",type:"Recovery",label:"Post-Game Flush",exercises:[
{name:"Stationary Bike",sets:1,reps:"20 min",rest:0,cue:"Zone 1. Clear lactate."},
{name:"Hip/Ankle Mobility",sets:1,reps:"15 min",rest:0,cue:"Address game-day tightness."},
]},
{day:"Tue",type:"Strength",label:"Full Body MED",exercises:[
{name:"Trap Bar Deadlift",sets:3,reps:"3",rest:180,cue:"80% 1RM. Fast concentric. Do not grind."},
{name:"DB Bench Press",sets:3,reps:"5",rest:120,cue:"Moderate weight. Save shoulders."},
{name:"Copenhagen Adductor",sets:2,reps:"8 ea",rest:60,cue:"Groin strain prevention."},
]},
{day:"Wed",type:"Conditioning",label:"Practice/Skill",exercises:[
{name:"Team Practice",sets:1,reps:"120 min",rest:0,cue:"Padded practice. High CNS tax."},
]},
{day:"Thu",type:"Strength",label:"Power Primer",exercises:[
{name:"Power Clean",sets:3,reps:"2",rest:120,cue:"70% 1RM. Move the bar as fast as possible."},
{name:"Med Ball Slams",sets:3,reps:"5",rest:60,cue:"Prime the CNS for contact."},
]},
{day:"Fri",type:"Recovery",label:"Walkthrough",exercises:[
{name:"Mobility Flow",sets:1,reps:"15 min",rest:0,cue:"Dynamic stretching only."},
]},
{day:"Sat",type:"Conditioning",label:"Game Day",exercises:[
{name:"Competition",sets:1,reps:"60 min",rest:0,cue:"Maximum output."},
]},
{day:"Sun",type:"Rest",label:"Full Rest",exercises:[{name:"Full Rest",sets:0,reps:"",rest:0,cue:""}]},
],
recovery:"Sleep 9+ hours. Prioritize calories. Do not chase PRs in the weight room.",
retest:"Brief 40-yard check every 4 weeks for performance decay.",
},
],
},
{
id:"basketball", name:"Basketball", abbr:"BK", color:"#FF6B35",
tag:"ATP-PC + Glycolytic · 30-40 explosive bursts per game",
qualities:["Vertical jump","Lateral agility","Repeated sprints"],
biometricFocus:"Monitor patellar tendon pain on a 1-10 scale daily. If >4, drop plyometric volume and swap squats for Spanish squat isometrics.",
baselineTests:[
{id:"vertjump",name:"Standing Vertical",unit:"inches",direction:"higher",
levels:[{l:"Elite",v:36},{l:"Advanced",v:30},{l:"Inter.",v:24},{l:"Beginner",v:18}],
protocol:"Feet flat, no step. Two-foot jump. Measure from standing reach. 3 attempts.",
why:"Most predictive physical attribute. Determines scoring near rim and shot-blocking."},
{id:"lane_agility",name:"Lane Agility",unit:"seconds",direction:"lower",
levels:[{l:"Elite",v:10.0},{l:"Advanced",v:10.8},{l:"Inter.",v:11.5},{l:"Beginner",v:13.0}],
protocol:"NBA combine agility test. 12×19ft rectangle. Sprint, shuffle, backpedal, shuffle. 2 attempts.",
why:"Measures lateral quickness, COD, and multi-directional speed."},
],
phases:[
{name:"Off-Season Structural",weeks:"Wks 1-6",color:"#0A84FF",
goal:"Build posterior chain strength and address unilateral asymmetries from the season.",
days:[
{day:"Mon",type:"Strength",label:"Posterior Focus",exercises:[
{name:"Romanian Deadlift",sets:4,reps:"6",rest:150,cue:"Hinge. Feel hamstrings load. RPE 7."},
{name:"Bulgarian Split Squat",sets:3,reps:"8 ea",rest:120,cue:"Vertical torso. Fix L/R imbalances."},
{name:"Nordic Hamstring Curl",sets:3,reps:"5",rest:120,cue:"Lower slowly. Use hands to return."},
]},
{day:"Tue",type:"Conditioning",label:"Court Agility",exercises:[
{name:"Defensive Slide Drill",sets:6,reps:"30s",rest:30,cue:"Stay low. Do not cross feet."},
{name:"17s Sprint",sets:10,reps:"Sideline-Sideline",rest:25,cue:"Exact game sprint interval. 25s rest."},
]},
{day:"Wed",type:"Strength",label:"Upper & Core",exercises:[
{name:"Pull-Up",sets:4,reps:"Max",rest:120,cue:"Dead hang start. Full extension. Count reps."},
{name:"DB Row",sets:3,reps:"10 ea",rest:90,cue:"Elbow drives back. Squeeze at top."},
{name:"Band External Rotation",sets:3,reps:"15 ea",rest:45,cue:"Shoulder health for shooters."},
]},
{day:"Thu",type:"Recovery",label:"Mobility & Isometrics",exercises:[
{name:"Spanish Squat Hold",sets:4,reps:"45s",rest:60,cue:"Patellar tendon health. Load the quads."},
{name:"Ankle Dorsiflexion",sets:3,reps:"10 ea",rest:0,cue:"Knee-to-wall. Heel flat."},
]},
{day:"Fri",type:"Strength",label:"Power Base",exercises:[
{name:"Box Squat",sets:4,reps:"4",rest:150,cue:"Sit back. Pause. Explode. Hip-dominant."},
{name:"Box Jump",sets:4,reps:"4",rest:120,cue:"24-30 inch box. Soft landing. Reset."},
{name:"Lateral Bound",sets:3,reps:"5 ea",rest:90,cue:"Max distance. Stick landing 1s."},
]},
{day:"Sat",type:"Conditioning",label:"Skill & Scrimmage",exercises:[
{name:"5-on-5 Scrimmage",sets:4,reps:"10 min",rest:120,cue:"Game pace. Attack the rim."},
]},
{day:"Sun",type:"Rest",label:"Full Rest",exercises:[{name:"Full Rest",sets:0,reps:"",rest:0,cue:""}]},
],
recovery:"Ankle ice post-session. 10 min calf stretching nightly.",
retest:"Vertical jump and lane agility at end of Week 6.",
},
{name:"French Contrast Peak",weeks:"Wks 7-12",color:"#FF6B35",
goal:"Maximize vertical jump. Trick the CNS using heavy-to-light contrast training.",
days:[
{day:"Mon",type:"Strength",label:"Lower Contrast",exercises:[
{name:"Box Squat @85%",sets:4,reps:"3",rest:15,cue:"Heavy squat → immediately depth jump → squat jump → pogo. 3-min after full round."},
{name:"Depth Jump",sets:4,reps:"3",rest:15,cue:"Step off 24in box. Minimum ground contact."},
{name:"Squat Jump (Light)",sets:4,reps:"3",rest:15,cue:"Max height intent."},
{name:"Reactive Pogo",sets:4,reps:"5",rest:180,cue:"Bounce. Stiff ankles."},
]},
{day:"Tue",type:"Recovery",label:"Active Recovery",exercises:[
{name:"Bike Zone 1",sets:1,reps:"15 min",rest:0,cue:"Flush only. HR below 130."},
]},
{day:"Wed",type:"Strength",label:"Upper Contrast",exercises:[
{name:"Weighted Pull-Up @85%",sets:4,reps:"3",rest:15,cue:"Heavy pull → explosive pull."},
{name:"Explosive Pull-Up",sets:4,reps:"3",rest:15,cue:"Max speed on the concentric."},
{name:"Clapping Push-Up",sets:4,reps:"4",rest:180,cue:"Reactive plyometric."},
]},
{day:"Thu",type:"Conditioning",label:"Game Speed",exercises:[
{name:"Lane Agility",sets:10,reps:"Max",rest:60,cue:"Timed every attempt. Record all."},
{name:"Vertical Jump Measure",sets:5,reps:"3",rest:60,cue:"Track weekly progress."},
]},
{day:"Fri",type:"Strength",label:"Accessory & Armor",exercises:[
{name:"Nordic Curl",sets:3,reps:"5",rest:120,cue:"ACL-protective hamstring strength."},
{name:"Copenhagen Adductor",sets:2,reps:"8 ea",rest:60,cue:"Groin injury prevention."},
]},
{day:"Sat",type:"Conditioning",label:"Scrimmage",exercises:[
{name:"High-Intensity Scrimmage",sets:6,reps:"10 min",rest:90,cue:"Maximum intensity."},
]},
{day:"Sun",type:"Rest",label:"Full Rest",exercises:[{name:"Full Rest",sets:0,reps:"",rest:0,cue:""}]},
],
recovery:"Protein 1g/lb BW. Sleep is the true vertical jump drug.",
retest:"Full vertical, lane agility, and 3/4-court sprint at Week 12.",
},
{name:"In-Season Microdosing",weeks:"Wks 13-30",color:"#30D158",
goal:"Maintain vertical jump and strength without adding systemic fatigue.",
days:[
{day:"Mon",type:"Recovery",label:"Post-Game Mobility",exercises:[
{name:"Hip 90/90",sets:2,reps:"2 min ea",rest:0,cue:"Restore IR/ER after heavy game minutes."},
]},
{day:"Tue",type:"Strength",label:"High Force / Low Volume",exercises:[
{name:"Trap Bar Jump",sets:3,reps:"3",rest:120,cue:"20% 1RM. Move the bar fast. No fatigue."},
{name:"Rear Foot Elevated Split Squat",sets:2,reps:"5 ea",rest:90,cue:"Heavy but submaximal (RPE 6)."},
]},
{day:"Wed",type:"Conditioning",label:"Court Practice",exercises:[
{name:"Team Practice",sets:1,reps:"90 min",rest:0,cue:"Tactical focus."},
]},
{day:"Thu",type:"Strength",label:"Upper Maintenance",exercises:[
{name:"DB Incline Press",sets:2,reps:"6",rest:90,cue:"RPE 7. Maintain pressing power."},
{name:"Chin-Ups",sets:2,reps:"8",rest:90,cue:"Bodyweight only."},
]},
{day:"Fri",type:"Recovery",label:"Game Prep",exercises:[
{name:"Shootaround",sets:1,reps:"30 min",rest:0,cue:"Dial in mechanics."},
]},
{day:"Sat",type:"Conditioning",label:"Game Day",exercises:[
{name:"Competition",sets:1,reps:"48 min",rest:0,cue:"Leave it on the floor."},
]},
{day:"Sun",type:"Rest",label:"Full Rest",exercises:[{name:"Full Rest",sets:0,reps:"",rest:0,cue:""}]},
],
recovery:"Ice baths and compression boots post-game.",
retest:"Jump and agility check every 6 weeks for performance decay.",
},
],
},
{
id:"mma", name:"MMA / Combat", abbr:"MC", color:"#FF453A",
tag:"All three energy systems · GPP defines outcomes",
qualities:["Work capacity","Grip endurance","Lactate clearance"],
biometricFocus:"Combat athletes overtrain chronically. Monitor resting HR. If elevated >8bpm from baseline, swap conditioning for Zone 2 recovery only.",
baselineTests:[
{id:"bike60",name:"Assault Bike 60s",unit:"calories",direction:"higher",
levels:[{l:"Elite",v:40},{l:"Advanced",v:34},{l:"Inter.",v:28},{l:"Beginner",v:20}],
protocol:"All-out for exactly 60 seconds. Arms and legs simultaneously. Record calories burned.",
why:"Best single-tool test of combat work capacity."},
{id:"pullups",name:"Max Pull-Ups",unit:"reps",direction:"higher",
levels:[{l:"Elite",v:25},{l:"Advanced",v:18},{l:"Inter.",v:12},{l:"Beginner",v:6}],
protocol:"Dead hang, overhand grip. Chin clears bar. Full extension each rep. To failure.",
why:"Upper body pulling strength predicts clinch control and guard retention."},
],
phases:[
{name:"Off-Camp GPP",weeks:"8 Weeks",color:"#0A84FF",
goal:"Build absolute strength and aerobic base without the stress of sparring.",
days:[
{day:"Mon",type:"Strength",label:"Max Lower",exercises:[
{name:"Trap Bar Deadlift",sets:5,reps:"3",rest:240,cue:"Heavy. This is your primary strength metric."},
{name:"Zercher Squat",sets:4,reps:"4",rest:180,cue:"Simulates opponent weight load. Core heavy."},
{name:"GHR",sets:3,reps:"8",rest:90,cue:"Posterior chain. Control the descent."},
]},
{day:"Tue",type:"Conditioning",label:"Aerobic Base",exercises:[
{name:"Assault Bike Zone 2",sets:1,reps:"45 min",rest:0,cue:"Nasal breathing. Heart rate 130-140."},
]},
{day:"Wed",type:"Strength",label:"Upper Pulling",exercises:[
{name:"Weighted Pull-Up",sets:5,reps:"3",rest:180,cue:"Pull-up strength wins fights. Log it."},
{name:"Pendlay Row",sets:4,reps:"4",rest:150,cue:"Explosive pull. Controlled return."},
{name:"Neck Harness",sets:4,reps:"20 ea",rest:60,cue:"4-way resistance. Choke defense."},
]},
{day:"Thu",type:"Conditioning",label:"GPP & Carry",exercises:[
{name:"Sandbag Carry",sets:5,reps:"40m",rest:90,cue:"Hug it tight. Breathe under load."},
{name:"Turkish Get-Up",sets:3,reps:"3 ea",rest:60,cue:"Deliberate movement. Grappling mobility."},
]},
{day:"Fri",type:"Strength",label:"Full Body Power",exercises:[
{name:"Power Clean",sets:5,reps:"3",rest:180,cue:"The takedown in a barbell movement."},
{name:"Push Press",sets:4,reps:"3",rest:150,cue:"Leg drive into locked arms."},
{name:"Med Ball Rotational Slam",sets:4,reps:"5 ea",rest:90,cue:"Hip initiation. Punch power."},
]},
{day:"Sat",type:"Conditioning",label:"Skill & Mat Time",exercises:[
{name:"Light Drilling",sets:1,reps:"60 min",rest:0,cue:"Technique only. No hard sparring."},
]},
{day:"Sun",type:"Rest",label:"Full Rest",exercises:[{name:"Full Rest",sets:0,reps:"",rest:0,cue:""}]},
],
recovery:"Eat in a surplus. This is the only phase where you actually build muscle.",
retest:"Assault bike 60s, deadlift 1RM, pull-up max at Week 8.",
},
{name:"Fight Camp",weeks:"Wks 1-6",color:"#FF9F0A",
goal:"Lactate tolerance, repeated power, and peaking specific grappling/striking energy systems.",
days:[
{day:"Mon",type:"Strength",label:"Power Endurance",exercises:[
{name:"Trap Bar Jump",sets:4,reps:"5",rest:90,cue:"25% 1RM. Explosive."},
{name:"Landmine Press",sets:4,reps:"8 ea",rest:60,cue:"Punching plane power."},
{name:"Towel Pull-Ups",sets:3,reps:"Max",rest:90,cue:"Grip-specific burn."},
]},
{day:"Tue",type:"Conditioning",label:"Alactic Intervals",exercises:[
{name:"Assault Bike Sprints",sets:8,reps:"10s/50s rest",rest:0,cue:"Max watts. Replenish ATP."},
]},
{day:"Wed",type:"Strength",label:"Armor & Isometrics",exercises:[
{name:"Zercher Hold",sets:3,reps:"45s",rest:90,cue:"Clinch endurance."},
{name:"Suitcase Carry",sets:3,reps:"30m ea",rest:60,cue:"Anti-lateral flexion. Takedown defense."},
{name:"Neck Circuit",sets:3,reps:"15 ea",rest:45,cue:"Keep neck strong as calories drop."},
]},
{day:"Thu",type:"Conditioning",label:"Lactate Tolerance",exercises:[
{name:"Airdyne Tabata",sets:1,reps:"8 rounds 20s/10s",rest:0,cue:"Live in the acid."},
]},
{day:"Fri",type:"Recovery",label:"Mobility",exercises:[
{name:"Hip 90/90",sets:1,reps:"3 min ea",rest:0,cue:"Open hips for high kicks and guard."},
]},
{day:"Sat",type:"Conditioning",label:"Hard Sparring",exercises:[
{name:"MMA Sparring",sets:5,reps:"5 min rounds",rest:60,cue:"Fight simulation. Mouthpiece in."},
]},
{day:"Sun",type:"Rest",label:"Full Rest",exercises:[{name:"Full Rest",sets:0,reps:"",rest:0,cue:""}]},
],
recovery:"Sleep is paramount as weight cut begins. Monitor hydration daily.",
retest:"Assault bike 60s at Week 4 of camp only.",
},
{name:"Fight Week Taper",weeks:"Week 8",color:"#FF453A",
goal:"Shed fatigue, preserve CNS sharpness, make weight.",
days:[
{day:"Mon",type:"Strength",label:"CNS Primer",exercises:[
{name:"Med Ball Throws",sets:3,reps:"3",rest:60,cue:"Fast and crisp. No fatigue."},
{name:"Plyo Push-Ups",sets:3,reps:"3",rest:60,cue:"Snap the hands."},
]},
{day:"Tue",type:"Conditioning",label:"Sweat Session",exercises:[
{name:"Grappling Dummy Throws",sets:5,reps:"1 min",rest:60,cue:"Wear sweat suit. Keep HR elevated."},
]},
{day:"Wed",type:"Recovery",label:"Weight Cut",exercises:[
{name:"Sauna / Bath",sets:1,reps:"As directed",rest:0,cue:"Water loading phase ending."},
]},
{day:"Thu",type:"Recovery",label:"Mobility Only",exercises:[
{name:"Dynamic Flow",sets:1,reps:"15 min",rest:0,cue:"Stay loose. No loading."},
]},
{day:"Fri",type:"Recovery",label:"Weigh-In",exercises:[
{name:"Rehydration Protocol",sets:1,reps:"Continuous",rest:0,cue:"Electrolytes and carbs immediately."},
]},
{day:"Sat",type:"Conditioning",label:"Fight Night",exercises:[
{name:"Walkout",sets:1,reps:"As needed",rest:0,cue:"Execute."},
]},
{day:"Sun",type:"Rest",label:"Full Rest",exercises:[{name:"Full Rest",sets:0,reps:"",rest:0,cue:""}]},
],
recovery:"Zero strength training. Focus on weight cut logistics and tactical visualization.",
retest:"Not applicable - performance is the test.",
},
],
},
{
id:"soccer", name:"Soccer", abbr:"SC", color:"#30D158",
tag:"Aerobic dominant · 10km+ with repeated maximal sprints",
qualities:["Repeated Sprint Ability","Hamstring resilience","Aerobic capacity"],
biometricFocus:"Track morning groin squeeze pain (1-10). If >4, remove all adductor loading and replace with isometric Copenhagen holds.",
baselineTests:[
{id:"yoyo",name:"Yo-Yo IR1 Level",unit:"level",direction:"higher",
levels:[{l:"Elite",v:19},{l:"Advanced",v:17},{l:"Inter.",v:15},{l:"Beginner",v:12}],
protocol:"20m run to audio beeps. Speed increases. 10s recovery jog each beep. Test ends on 2nd miss.",
why:"Gold standard for predicting high-speed running match capacity."},
{id:"nordic",name:"Nordic Curl Reps",unit:"reps",direction:"higher",
levels:[{l:"Elite",v:12},{l:"Advanced",v:8},{l:"Inter.",v:4},{l:"Beginner",v:1}],
protocol:"Ankles anchored. Lower torso to floor under control - hands catch at bottom. Count controlled reps.",
why:"Hamstring strain is the #1 time-loss injury in soccer. This tests your armor."},
],
phases:[
{name:"Off-Season Base",weeks:"Wks 1-6",color:"#0A84FF",
goal:"Rebuild the aerobic engine and structurally bulletproof the hamstrings and groin.",
days:[
{day:"Mon",type:"Conditioning",label:"Zone 2 Accumulation",exercises:[
{name:"Zone 2 Run",sets:1,reps:"45 min",rest:0,cue:"Heart rate 130-140bpm. Do not let it spike."},
]},
{day:"Tue",type:"Strength",label:"Structural Lower",exercises:[
{name:"Romanian Deadlift",sets:4,reps:"8",rest:120,cue:"Eccentric focus. 4 seconds down."},
{name:"Copenhagen Adductor",sets:3,reps:"8 ea",rest:90,cue:"Side plank top leg elevated."},
{name:"Nordic Hamstring Curl",sets:3,reps:"5",rest:120,cue:"Resist gravity as long as possible."},
]},
{day:"Wed",type:"Conditioning",label:"Extensive Tempo",exercises:[
{name:"Tempo Runs",sets:6,reps:"3 min",rest:60,cue:"75% max speed. Smooth, relaxed mechanics."},
]},
{day:"Thu",type:"Recovery",label:"Joint Maintenance",exercises:[
{name:"Hip Flexor Stretch",sets:3,reps:"60s ea",rest:0,cue:"Open the hips after running volume."},
{name:"Ankle Mobility",sets:2,reps:"15 ea",rest:0,cue:"Knee to wall glides."},
]},
{day:"Fri",type:"Strength",label:"Unilateral Stability",exercises:[
{name:"Bulgarian Split Squat",sets:3,reps:"8 ea",rest:120,cue:"Deep stretch. Stabilize the knee."},
{name:"Single-Leg Calf Raise",sets:3,reps:"15 ea",rest:60,cue:"Achilles resilience."},
]},
{day:"Sat",type:"Conditioning",label:"Long Aerobic",exercises:[
{name:"Zone 2 Run",sets:1,reps:"60 min",rest:0,cue:"Conversational pace. Nasal breathing."},
]},
{day:"Sun",type:"Rest",label:"Full Rest",exercises:[{name:"Full Rest",sets:0,reps:"",rest:0,cue:""}]},
],
recovery:"Protein 1.8g/kg bodyweight. Rebuild tissue damaged from the season.",
retest:"Yo-Yo IR1 and Nordic curl reps at end of Week 6.",
},
{name:"Pre-Season RSA",weeks:"Wks 7-10",color:"#FF9F0A",
goal:"Convert strength to power and peak Repeated Sprint Ability (RSA) for match demands.",
days:[
{day:"Mon",type:"Strength",label:"Power Development",exercises:[
{name:"Trap Bar Jump",sets:4,reps:"4",rest:150,cue:"Light load. Max explosion."},
{name:"Sled Push",sets:5,reps:"15m",rest:90,cue:"Heavy. Acceleration mechanics."},
]},
{day:"Tue",type:"Conditioning",label:"MAS Intervals",exercises:[
{name:"15s/15s Intervals",sets:20,reps:"15s run",rest:15,cue:"100% MAS pace. 15s passive rest."},
]},
{day:"Wed",type:"Recovery",label:"Active Flush",exercises:[
{name:"Bike Zone 1",sets:1,reps:"20 min",rest:0,cue:"Clear lactate. Zero resistance."},
]},
{day:"Thu",type:"Conditioning",label:"Repeated Sprints",exercises:[
{name:"Shuttle Sprints",sets:8,reps:"30m",rest:30,cue:"Max effort. Incomplete recovery."},
]},
{day:"Fri",type:"Strength",label:"Armor Maintenance",exercises:[
{name:"Nordic Curl",sets:3,reps:"4",rest:120,cue:"Maintain eccentric strength."},
{name:"Lateral Bound",sets:4,reps:"5 ea",rest:90,cue:"Change of direction power."},
]},
{day:"Sat",type:"Conditioning",label:"Match Simulation",exercises:[
{name:"Small Sided Games",sets:1,reps:"45 min",rest:0,cue:"High intensity, chaotic COD."},
]},
{day:"Sun",type:"Rest",label:"Full Rest",exercises:[{name:"Full Rest",sets:0,reps:"",rest:0,cue:""}]},
],
recovery:"Carb load before Sat simulation. Ice baths post-session.",
retest:"10m sprint and Nordic curl at Week 10.",
},
{name:"In-Season Fixture Mgmt",weeks:"Wks 11-38",color:"#30D158",
goal:"Manage CNS fatigue. Peak for Saturday. Prevent muscle decay.",
days:[
{day:"Mon",type:"Recovery",label:"Match Recovery MD+2",exercises:[
{name:"Pool/Bike Flush",sets:1,reps:"20 min",rest:0,cue:"Hydrotherapy or very light spin."},
{name:"Tissue Prep",sets:1,reps:"15 min",rest:0,cue:"Foam roll calves, quads, IT band."},
]},
{day:"Tue",type:"Strength",label:"Neurological Primer",exercises:[
{name:"Box Squat",sets:3,reps:"3",rest:120,cue:"75% 1RM. Move the bar fast. No soreness."},
{name:"Copenhagen Hold",sets:2,reps:"30s ea",rest:60,cue:"Isometric only. Prevent groin decay."},
]},
{day:"Wed",type:"Conditioning",label:"Intensive Tactical",exercises:[
{name:"Pitch Session",sets:1,reps:"90 min",rest:0,cue:"High-speed running accumulation."},
]},
{day:"Thu",type:"Recovery",label:"Taper MD-2",exercises:[
{name:"Tactical Walkthrough",sets:1,reps:"45 min",rest:0,cue:"Low physical load."},
]},
{day:"Fri",type:"Strength",label:"Activation MD-1",exercises:[
{name:"Pogo Jumps",sets:3,reps:"10",rest:60,cue:"Stiff ankles. Wake up CNS."},
{name:"Short Sprints",sets:3,reps:"10m",rest:60,cue:"Two steps max intent."},
]},
{day:"Sat",type:"Conditioning",label:"Match Day",exercises:[
{name:"90 Min Match",sets:1,reps:"Full",rest:0,cue:"Execute."},
]},
{day:"Sun",type:"Rest",label:"Passive Recovery",exercises:[{name:"Full Rest",sets:0,reps:"",rest:0,cue:""}]},
],
recovery:"Carb reload immediately post-match. Sleep 9 hours minimum.",
retest:"Yo-Yo IR1 at mid-season and end of season.",
},
],
},
{
id:"cycling", name:"Cycling", abbr:"CY", color:"#BF5AF2",
tag:"Aerobic dominant · FTP drives every training zone",
qualities:["FTP (W/kg)","Lactate threshold","Fat oxidation"],
biometricFocus:"Track morning HRV. If sympathetic dominance is high, swap Sweet Spot intervals for Zone 2 - never force intervals on a compromised CNS.",
baselineTests:[
{id:"ftp",name:"20-Min FTP Test",unit:"W/kg",direction:"higher",
levels:[{l:"Elite",v:4.5},{l:"Advanced",v:3.6},{l:"Inter.",v:2.8},{l:"Beginner",v:2.0}],
protocol:"15 min warmup. 20 minutes highest sustainable average power. Multiply avg watts × 0.95. Divide by bodyweight in kg.",
why:"Sets every training zone. The ultimate metric of cycling fitness."},
],
phases:[
{name:"Base Phase",weeks:"12 Weeks",color:"#0A84FF",
goal:"Mitochondrial density and fat oxidation. Build the foundation.",
days:[
{day:"Mon",type:"Recovery",label:"Active Rest",exercises:[{name:"Zone 1 Spin",sets:1,reps:"30 min",rest:0,cue:"Just turning the pedals. HR below 110."}]},
{day:"Tue",type:"Strength",label:"Off-Bike Structural",exercises:[
{name:"Single-Leg Press",sets:4,reps:"8 ea",rest:90,cue:"Fix bilateral deficits."},
{name:"Bulgarian Split Squat",sets:3,reps:"8 ea",rest:90,cue:"Load the quads and glutes."},
{name:"Plank Variations",sets:3,reps:"60s",rest:60,cue:"Anti-extension for aero posture."},
]},
{day:"Wed",type:"Conditioning",label:"Zone 2 Accumulation",exercises:[
{name:"Endurance Ride",sets:1,reps:"90 min",rest:0,cue:"65-75% FTP. Steady pressure."},
]},
{day:"Thu",type:"Conditioning",label:"Tempo Blocks",exercises:[
{name:"Tempo Intervals",sets:3,reps:"15 min",rest:300,cue:"80-85% FTP. 5-min rest."},
]},
{day:"Fri",type:"Recovery",label:"Mobility",exercises:[
{name:"Hip Flexor Stretch",sets:3,reps:"60s ea",rest:0,cue:"Counteract cycling posture."},
{name:"Thoracic Extension",sets:2,reps:"15",rest:0,cue:"Foam roller on mid-back."},
]},
{day:"Sat",type:"Conditioning",label:"Long Endurance Ride",exercises:[
{name:"Zone 2 Long Ride",sets:1,reps:"3-4 hours",rest:0,cue:"Do not exceed Z2. Fuel with 60g carbs/hr."},
]},
{day:"Sun",type:"Conditioning",label:"Endurance Ride",exercises:[
{name:"Zone 2 Ride",sets:1,reps:"2 hours",rest:0,cue:"Fatigue resistance training."},
]},
],
recovery:"Heavy carbohydrate fueling during Z2 rides to train the gut.",
retest:"20-min FTP test at end of Base Phase.",
},
{name:"Build Phase",weeks:"8 Weeks",color:"#FF9F0A",
goal:"Raise the roof. Sweet Spot and VO₂ Max to drag FTP upward.",
days:[
{day:"Mon",type:"Rest",label:"Full Rest",exercises:[{name:"Full Rest",sets:0,reps:"",rest:0,cue:""}]},
{day:"Tue",type:"Conditioning",label:"VO₂ Max Intervals",exercises:[
{name:"Microbursts",sets:3,reps:"10×30s on/30s off",rest:300,cue:"120% FTP. Max aerobic uptake."},
]},
{day:"Wed",type:"Conditioning",label:"Zone 2 Recovery",exercises:[
{name:"Endurance Ride",sets:1,reps:"60 min",rest:0,cue:"Strict Z2. Flush legs."},
]},
{day:"Thu",type:"Conditioning",label:"Sweet Spot",exercises:[
{name:"Sweet Spot Intervals",sets:3,reps:"20 min",rest:300,cue:"88-92% FTP. Time-efficient FTP builder."},
]},
{day:"Fri",type:"Strength",label:"Maintenance",exercises:[
{name:"Trap Bar Deadlift",sets:3,reps:"4",rest:120,cue:"RPE 7. Maintain posterior chain."},
{name:"Core Anti-Rotation",sets:3,reps:"10 ea",rest:60,cue:"Pallof press."},
]},
{day:"Sat",type:"Conditioning",label:"Over-Unders",exercises:[
{name:"Criss-Cross Intervals",sets:3,reps:"12 min",rest:300,cue:"2 min @95%, 1 min @105%. Clear lactate."},
]},
{day:"Sun",type:"Conditioning",label:"Long Endurance",exercises:[
{name:"Zone 2 Ride",sets:1,reps:"3 hours",rest:0,cue:"Add 3-4 random Z4 surges."},
]},
],
recovery:"Protein intake high post-VO₂ sessions. Foam roll IT bands daily.",
retest:"20-min FTP test at end of Build Phase.",
},
],
},
{
id:"baseball", name:"Baseball", abbr:"BB", color:"#0066CC",
tag:"ATP-PC dominant · Unilateral high-velocity power",
qualities:["Rotational power","Arm care resilience","Lateral explosiveness"],
biometricFocus:"Monitor throwing shoulder Internal Rotation (IR). If deficit >15° vs non-throwing arm, initiate sleeper stretch protocol immediately.",
baselineTests:[
{id:"rot_mb",name:"Rotational MB Throw",unit:"meters",direction:"higher",
levels:[{l:"Elite",v:18},{l:"Advanced",v:14},{l:"Inter.",v:10},{l:"Beginner",v:7}],
protocol:"Stand sideways to wall. Explosively rotate and throw 4kg ball. 5 throws dominant side. Record average.",
why:"Measures kinetic chain power from hips to hands - predicts exit velocity and pitch velocity."},
],
phases:[
{name:"Off-Season: No Throw",weeks:"8 Weeks",color:"#0A84FF",
goal:"Complete arm rest. Rebuild bilateral symmetry and lower body absolute strength.",
days:[
{day:"Mon",type:"Strength",label:"Max Lower",exercises:[
{name:"Trap Bar Deadlift",sets:4,reps:"4",rest:180,cue:"Hip hinge power base. Drive ground away."},
{name:"Split Squat",sets:3,reps:"8 ea",rest:120,cue:"Stride leg stability."},
{name:"Glute Bridge",sets:3,reps:"12",rest:60,cue:"Squeeze top 1 second."},
]},
{day:"Tue",type:"Recovery",label:"Arm Care & Mobility",exercises:[
{name:"Band External Rotation",sets:3,reps:"15 ea",rest:45,cue:"Rebuild posterior rotator cuff."},
{name:"Face Pull",sets:3,reps:"15",rest:45,cue:"Scapular retraction."},
{name:"Hip 90/90",sets:2,reps:"2 min ea",rest:0,cue:"Thoracic and hip dissociation."},
]},
{day:"Wed",type:"Strength",label:"Upper Push (Shoulder Safe)",exercises:[
{name:"Landmine Press",sets:4,reps:"8 ea",rest:90,cue:"Unilateral. Scapula moves freely."},
{name:"Push-Up",sets:3,reps:"Max",rest:90,cue:"Serratus anterior activation."},
{name:"DB Row",sets:4,reps:"8 ea",rest:90,cue:"Pulling volume > Pushing volume."},
]},
{day:"Thu",type:"Conditioning",label:"Alactic Sprints",exercises:[
{name:"10-Yard Sprints",sets:8,reps:"Max effort",rest:60,cue:"First step quickness. Base stealing."},
]},
{day:"Fri",type:"Strength",label:"Rotational Core",exercises:[
{name:"Cable Rotational Chop",sets:4,reps:"8 ea",rest:90,cue:"Drive from back hip."},
{name:"Med Ball Rotational Slam",sets:4,reps:"6 ea",rest:90,cue:"Max intent. Hit the wall hard."},
]},
{day:"Sat",type:"Recovery",label:"Active Rest",exercises:[
{name:"Bike Flush",sets:1,reps:"20 min",rest:0,cue:"Zone 1."},
]},
{day:"Sun",type:"Rest",label:"Full Rest",exercises:[{name:"Full Rest",sets:0,reps:"",rest:0,cue:""}]},
],
recovery:"ZERO throwing. Let the UCL and labrum heal completely.",
retest:"Rotational MB throw at Week 8.",
},
{name:"Pre-Season: Velo Phase",weeks:"Wks 9-14",color:"#FF9F0A",
goal:"Ramp up throwing volume. Translate gym strength into rotational velocity.",
days:[
{day:"Mon",type:"Strength",label:"Power & Velocity",exercises:[
{name:"Power Clean",sets:4,reps:"3",rest:180,cue:"Fast triple extension."},
{name:"Lateral Bound",sets:4,reps:"4 ea",rest:90,cue:"Push off the rubber simulation."},
{name:"Rotational Med Ball Throw",sets:5,reps:"4 ea",rest:90,cue:"Lighter ball (2kg). Max velocity."},
]},
{day:"Tue",type:"Skill",label:"Throwing Program",exercises:[
{name:"Long Toss",sets:1,reps:"Ramp up",rest:0,cue:"Follow interval throwing program."},
]},
{day:"Wed",type:"Strength",label:"Arm Armor",exercises:[
{name:"Bottoms-Up KB Press",sets:3,reps:"8 ea",rest:90,cue:"Cuff stabilization."},
{name:"Inverted Row",sets:4,reps:"10",rest:90,cue:"Upper back endurance."},
{name:"Y-T-W Raises",sets:3,reps:"10 ea",rest:60,cue:"Light weight. Scapular control."},
]},
{day:"Thu",type:"Conditioning",label:"Agility",exercises:[
{name:"Pro Agility (5-10-5)",sets:6,reps:"Max effort",rest:90,cue:"Fielding COD mechanics."},
]},
{day:"Fri",type:"Skill",label:"Bullpen / BP",exercises:[
{name:"Skill Work",sets:1,reps:"Targeted",rest:0,cue:"High intensity throwing/hitting."},
]},
{day:"Sat",type:"Strength",label:"Lower Primer",exercises:[
{name:"Box Squat",sets:4,reps:"3",rest:120,cue:"Fast concentric. 70% 1RM."},
]},
{day:"Sun",type:"Rest",label:"Full Rest",exercises:[{name:"Full Rest",sets:0,reps:"",rest:0,cue:""}]},
],
recovery:"Sleeper stretch and cross-body stretch post-throwing.",
retest:"Rotational MB throw and 60-yard dash at Week 14.",
},
],
},
{
id:"golf", name:"Golf", abbr:"GF", color:"#00C7BE",
tag:"ATP-PC per swing · High rotational torque per round",
qualities:["X-factor rotation","Clubhead speed","Anti-extension core"],
biometricFocus:"Monitor lower back tightness. If unilateral QL tightness presents, swap rotational power work for anti-rotation Pallof holds only.",
baselineTests:[
{id:"hip_ir",name:"Hip Internal Rotation",unit:"degrees",direction:"higher",
levels:[{l:"Elite",v:45},{l:"Advanced",v:35},{l:"Inter.",v:25},{l:"Beginner",v:15}],
protocol:"Sit on chair edge. Foot rotates outward (IR). Measure angle with phone inclinometer. Test both hips.",
why:"#1 predictor of X-factor. Restriction forces lumbar compensation - root cause of golf back injuries."},
],
phases:[
{name:"Off-Season Mobility & Strength",weeks:"12 Weeks",color:"#0A84FF",
goal:"Restore bilateral symmetry. Unlock hips and T-spine to increase pain-free X-factor.",
days:[
{day:"Mon",type:"Strength",label:"Lower Stability",exercises:[
{name:"Single-Leg RDL",sets:4,reps:"8 ea",rest:90,cue:"Balance. Glute engagement for follow-through."},
{name:"Goblet Squat",sets:3,reps:"10",rest:90,cue:"Maintain upright torso throughout."},
{name:"Dead Bug",sets:3,reps:"10 ea",rest:60,cue:"Anti-extension. Prevents early extension in swing."},
]},
{day:"Tue",type:"Recovery",label:"Mobility Block",exercises:[
{name:"Hip 90/90",sets:1,reps:"3 min ea",rest:0,cue:"Pry open internal rotation."},
{name:"Open Book T-Spine",sets:2,reps:"10 ea",rest:0,cue:"Shoulder blades reach for floor."},
]},
{day:"Wed",type:"Strength",label:"Rotational Force",exercises:[
{name:"Cable Woodchop",sets:4,reps:"8 ea",rest:90,cue:"Initiate from the ground up."},
{name:"Med Ball Scoop Toss",sets:4,reps:"6 ea",rest:90,cue:"Hip to shoulder force transfer."},
{name:"Side Plank",sets:3,reps:"45s ea",rest:60,cue:"Oblique rigidity."},
]},
{day:"Thu",type:"Conditioning",label:"Aerobic Base",exercises:[
{name:"Incline Treadmill Walk",sets:1,reps:"30 min",rest:0,cue:"Zone 2. Simulate walking the course."},
]},
{day:"Fri",type:"Strength",label:"Speed & Power",exercises:[
{name:"Kettlebell Swing",sets:4,reps:"12",rest:90,cue:"Violent hip hinge. Glute power."},
{name:"Landmine Rotation",sets:3,reps:"10 ea",rest:90,cue:"Control the eccentric phase."},
]},
{day:"Sat",type:"Recovery",label:"Active Rest",exercises:[
{name:"Yoga Flow",sets:1,reps:"20 min",rest:0,cue:"Focus on breath and rotation."},
]},
{day:"Sun",type:"Rest",label:"Full Rest",exercises:[{name:"Full Rest",sets:0,reps:"",rest:0,cue:""}]},
],
recovery:"Do not add load if mobility is compromised. Form > weight always.",
retest:"Hip IR angle and single-leg balance at Week 12.",
},
{name:"In-Season Maintenance",weeks:"On-going",color:"#30D158",
goal:"Maintain clubhead speed. Do not introduce systemic fatigue that ruins fine motor skills.",
days:[
{day:"Mon",type:"Strength",label:"Low Volume Power",exercises:[
{name:"Med Ball Rotational Throw",sets:3,reps:"4 ea",rest:60,cue:"Max speed. Lighter ball."},
{name:"Cable Anti-Rotation",sets:2,reps:"10 ea",rest:60,cue:"Core stiffness."},
]},
{day:"Tue",type:"Skill",label:"Range Session",exercises:[
{name:"Superspeed Training",sets:1,reps:"Protocol",rest:0,cue:"Overspeed protocol. Log MPH gains."},
]},
{day:"Wed",type:"Strength",label:"Mobility & Primer",exercises:[
{name:"Hip IR Stretch",sets:3,reps:"60s ea",rest:0,cue:"Open the lead hip."},
{name:"Kettlebell Swing",sets:3,reps:"8",rest:60,cue:"Crisp lockouts."},
]},
{day:"Thu",type:"Skill",label:"Course Play",exercises:[
{name:"9 Holes",sets:1,reps:"Play",rest:0,cue:"Walk the course if possible."},
]},
{day:"Fri",type:"Recovery",label:"Mobility",exercises:[
{name:"T-Spine & Hips",sets:1,reps:"15 min",rest:0,cue:"Release tension."},
]},
{day:"Sat",type:"Skill",label:"Tournament / 18 Holes",exercises:[
{name:"18 Holes",sets:1,reps:"Play",rest:0,cue:"Execute the game plan."},
]},
{day:"Sun",type:"Rest",label:"Full Rest",exercises:[{name:"Full Rest",sets:0,reps:"",rest:0,cue:""}]},
],
recovery:"Zero heavy lifting 48 hours prior to competitive rounds.",
retest:"Clubhead speed with launch monitor every 4 weeks.",
},
],
},
// ─── REMAINING SPORTS (streamlined with macrocycle structure) ──
{
id:"running", name:"Track & Field", abbr:"TF", color:"#0A84FF",
tag:"Event-dependent · Sprints: ATP-PC · Distance: Aerobic",
qualities:["Running economy","Tendon resilience","Event-specific power"],
biometricFocus:"Track Achilles and patellar tendon stiffness on a 1-10 scale. If >4, remove plyometrics and replace with isometric calf holds.",
baselineTests:[
{id:"mile",name:"1-Mile Time Trial",unit:"min:sec",direction:"lower",
levels:[{l:"Elite",v:"4:30"},{l:"Advanced",v:"5:30"},{l:"Inter.",v:"7:00"},{l:"Beginner",v:"9:00"}],
protocol:"Warm up 10 min. Run 1 mile at maximum sustainable effort. Record total time.",
why:"Predicts VO₂max within 5% and sets all interval paces."},
{id:"calf_raise",name:"Single-Leg Calf Raise",unit:"reps",direction:"higher",
levels:[{l:"Elite",v:40},{l:"Advanced",v:25},{l:"Inter.",v:15},{l:"Beginner",v:8}],
protocol:"Step edge. Full range - heel below, rise to maximum. To failure. Test both legs.",
why:"Achilles tendon resilience - the most career-ending running injury."},
],
phases:[
{name:"Base Building",weeks:"Wks 1-12",color:"#0A84FF",
goal:"High volume, low intensity. Aerobic engine and structural resilience.",
days:[
{day:"Mon",type:"Conditioning",label:"Easy Run",exercises:[{name:"Easy Run",sets:1,reps:"45 min",rest:0,cue:"65% max HR. Conversational pace. Note distance."}]},
{day:"Tue",type:"Strength",label:"Injury Prevention",exercises:[
{name:"Single-Leg Calf Raise",sets:3,reps:"15 ea",rest:90,cue:"Full range. Step edge. Count every rep."},
{name:"Romanian Deadlift",sets:3,reps:"8",rest:90,cue:"Hamstring load. Eccentric focus."},
{name:"Glute Bridge",sets:3,reps:"15",rest:60,cue:"Hip extension = propulsion."},
]},
{day:"Wed",type:"Conditioning",label:"Tempo Run",exercises:[{name:"Tempo Run",sets:1,reps:"20 min",rest:0,cue:"85% max HR. Hard but sustainable."}]},
{day:"Thu",type:"Recovery",label:"Mobility",exercises:[
{name:"Hip Flexor Stretch",sets:3,reps:"60s ea",rest:0,cue:"Every stride loads the hip flexor."},
{name:"Calf Stretch",sets:3,reps:"45s ea",rest:0,cue:"Straight and bent knee. 3 min total per leg."},
]},
{day:"Fri",type:"Strength",label:"Plyos & Drills",exercises:[
{name:"Pogo Jump",sets:3,reps:"20",rest:60,cue:"Stiff ankle. Minimize ground contact."},
{name:"A-Skip",sets:4,reps:"20m",rest:60,cue:"Knee to 90°. Pawing action."},
]},
{day:"Sat",type:"Conditioning",label:"Long Run",exercises:[{name:"Long Run",sets:1,reps:"60-80 min",rest:0,cue:"Easy pace. Add 5 min per week."}]},
{day:"Sun",type:"Rest",label:"Full Rest",exercises:[{name:"Full Rest",sets:0,reps:"",rest:0,cue:"Never increase weekly mileage >10% per week."}]},
],
recovery:"10% mileage rule is law. Any tendon tenderness = immediate 50% load reduction.",
retest:"1-mile time trial and calf raise test at Week 12.",
},
],
},
{
id:"swimming", name:"Swimming", abbr:"SW", color:"#5AC8FA",
tag:"Aerobic dominant · Shoulder health is the career variable",
qualities:["Shoulder integrity","Pull strength","VO₂max"],
biometricFocus:"Monitor shoulder internal rotation daily. If posterior capsule stiffness >4/10, replace all pressing with external rotation work.",
baselineTests:[
{id:"swim200",name:"200m Time Trial",unit:"min:sec",direction:"lower",
levels:[{l:"Elite",v:"1:50"},{l:"Advanced",v:"2:05"},{l:"Inter.",v:"2:25"},{l:"Beginner",v:"3:00"}],
protocol:"After warm-up, rest 5 min. Swim 200m at maximum sustainable effort in primary stroke.",
why:"Balanced test of aerobic capacity and sustainable speed."},
{id:"pullups_swim",name:"Max Pull-Ups",unit:"reps",direction:"higher",
levels:[{l:"Elite",v:25},{l:"Advanced",v:15},{l:"Inter.",v:8},{l:"Beginner",v:4}],
protocol:"Overhand grip, dead hang. Chin clears bar. Full extension each rep. Count to failure.",
why:"Strongest dryland predictor of in-water pull-phase power."},
],
phases:[
{name:"Volume Base",weeks:"Wks 1-16",color:"#0A84FF",
goal:"High yardage, technique focus, dryland foundation. No intensity yet.",
days:[
{day:"Mon",type:"Conditioning",label:"Pool: Technique",exercises:[
{name:"Warm-Up 200m",sets:1,reps:"Easy",rest:0,cue:"Smooth. Feel the water."},
{name:"10×100m Technique",sets:10,reps:"Easy pace",rest:30,cue:"Focus on catch and pull. Not speed."},
]},
{day:"Tue",type:"Strength",label:"Dryland Pull",exercises:[
{name:"Lat Pull-Down",sets:4,reps:"8",rest:90,cue:"Wide grip. Mimic the catch."},
{name:"Face Pull",sets:3,reps:"15",rest:60,cue:"Shoulder health. Every session."},
{name:"Scapular Pull-Up",sets:3,reps:"10",rest:60,cue:"Shrug at the top. Scapular control."},
{name:"Band External Rotation",sets:3,reps:"15 ea",rest:45,cue:"Protect the shoulder daily."},
]},
{day:"Wed",type:"Conditioning",label:"Pool: Threshold",exercises:[
{name:"10×200m Threshold",sets:10,reps:"Threshold pace",rest:15,cue:"15s rest. Hard but controlled."},
]},
{day:"Thu",type:"Recovery",label:"Dryland Mobility",exercises:[
{name:"Hip Flexor Stretch",sets:3,reps:"60s ea",rest:0,cue:"Tight hip flexors kill kick amplitude."},
{name:"Thoracic Extension",sets:3,reps:"10",rest:0,cue:"Foam roller on mid-back."},
]},
{day:"Fri",type:"Conditioning",label:"Pool: VO₂max",exercises:[
{name:"6×50m VO₂max",sets:6,reps:"110% effort",rest:60,cue:"All-out. 60s rest. Raises the ceiling."},
]},
{day:"Sat",type:"Strength",label:"Dryland Power",exercises:[
{name:"Explosive Pull-Up",sets:4,reps:"4",rest:120,cue:"Maximum speed on concentric."},
{name:"Anti-Rotation Press",sets:3,reps:"10 ea",rest:60,cue:"Trunk stability = power transfer."},
]},
{day:"Sun",type:"Rest",label:"Full Rest",exercises:[{name:"Full Rest",sets:0,reps:"",rest:0,cue:""}]},
],
recovery:"Shoulder external rotation protocol daily. No pressing movements in-season.",
retest:"200m time trial and pull-up max at Week 16.",
},
],
},
{
id:"tennis", name:"Tennis", abbr:"TN", color:"#FFD60A",
tag:"ATP-PC · Average point 3-7 seconds",
qualities:["Change of direction","Rotational power","Shoulder durability"],
biometricFocus:"Monitor lateral elbow pain (1-10) daily. If >3, remove wrist flexion loading and initiate eccentric wrist extensor protocol.",
baselineTests:[
{id:"proagility",name:"Pro Agility (5-10-5)",unit:"seconds",direction:"lower",
levels:[{l:"Elite",v:4.0},{l:"Advanced",v:4.4},{l:"Inter.",v:4.8},{l:"Beginner",v:5.2}],
protocol:"3 cones, 5 yards each side. Sprint right, touch, sprint left 10 yards, touch, sprint 5 yards back. 3 attempts.",
why:"Most transferable agility test for tennis. Multi-directional speed with rapid COD."},
],
phases:[
{name:"Off-Season Structural Base",weeks:"8 Weeks",color:"#0A84FF",
goal:"Rebuild bilateral symmetry from years of one-sided play.",
days:[
{day:"Mon",type:"Strength",label:"Lower + Rotation",exercises:[
{name:"Split Squat",sets:4,reps:"8 ea",rest:120,cue:"Every court movement is single-leg."},
{name:"Romanian Deadlift",sets:3,reps:"8",rest:90,cue:"Posterior chain for deceleration."},
{name:"Cable Rotational Chop",sets:3,reps:"10 ea",rest:90,cue:"Hip initiation. The groundstroke in the gym."},
]},
{day:"Tue",type:"Recovery",label:"Shoulder Health",exercises:[
{name:"Band External Rotation",sets:3,reps:"15 ea",rest:45,cue:"Serve creates massive IR force. Balance it."},
{name:"Face Pull",sets:3,reps:"15",rest:45,cue:"Posterior shoulder. Every session."},
{name:"Hip 90/90 Stretch",sets:2,reps:"2 min ea",rest:0,cue:"Serve hip mobility. Restriction = lumbar comp."},
]},
{day:"Wed",type:"Strength",label:"Power Development",exercises:[
{name:"Med Ball Rotational Throw",sets:4,reps:"6 ea",rest:90,cue:"Hip-to-shoulder power. This IS the groundstroke."},
{name:"Box Jump",sets:3,reps:"4",rest:120,cue:"Split-step explosive power."},
]},
{day:"Thu",type:"Conditioning",label:"Agility",exercises:[
{name:"Pro Agility",sets:10,reps:"Full effort",rest:60,cue:"Timed. Record every rep."},
{name:"Spider Drill",sets:8,reps:"Full effort",rest:60,cue:"Court-specific multi-directional."},
]},
{day:"Fri",type:"Strength",label:"Accessory",exercises:[
{name:"Wrist Eccentric Loading",sets:3,reps:"15",rest:45,cue:"Tennis elbow prevention. Eccentric emphasis."},
{name:"Single-Leg Balance",sets:3,reps:"45s ea",rest:0,cue:"Eyes closed. Every finish position is single-leg."},
]},
{day:"Sat",type:"Conditioning",label:"Point Intervals",exercises:[
{name:"10s Max Burst",sets:20,reps:"Full effort",rest:20,cue:"Mirrors the point duration and work:rest exactly."},
]},
{day:"Sun",type:"Rest",label:"Full Rest",exercises:[{name:"Full Rest",sets:0,reps:"",rest:0,cue:""}]},
],
recovery:"Wrist and elbow monitoring. Any lateral elbow pain = immediate eccentric rehab.",
retest:"Pro agility and overhead med ball throw at end of Week 8.",
},
],
},
{
id:"hockey", name:"Ice Hockey", abbr:"IH", color:"#64D2FF",
tag:"ATP-PC dominant · 45-second shifts at near-maximum intensity",
qualities:["Lower body power","Lateral agility","Repeated shift capacity"],
biometricFocus:"Monitor groin squeeze force daily (adductor squeeze test). If pain >3/10, remove all Copenhagen loading and substitute isometric holds.",
baselineTests:[
{id:"broadjump",name:"Broad Jump",unit:"feet/inches",direction:"higher",
levels:[{l:"Elite",v:"9'6+"},{l:"Advanced",v:"8'6-9'5"},{l:"Inter.",v:"7'6-8'5"},{l:"Beginner",v:"<7'6"}],
protocol:"Feet shoulder-width. Counter-movement jump forward. Both feet land. Measure.",
why:"Horizontal power predicts skating stride power better than vertical jump."},
],
phases:[
{name:"Off-Ice Strength",weeks:"12 Weeks Off-Season",color:"#0A84FF",
goal:"Build the largest dryland strength base possible before returning to skates.",
days:[
{day:"Mon",type:"Strength",label:"Lower Power",exercises:[
{name:"Trap Bar Deadlift",sets:5,reps:"3",rest:240,cue:"Hip power in neutral torso. The skating stride."},
{name:"Lateral Squat",sets:4,reps:"6 ea",rest:150,cue:"Hockey stride is lateral. Most sport-specific."},
{name:"Broad Jump",sets:4,reps:"4",rest:120,cue:"Record distance. Track improvement weekly."},
{name:"Copenhagen Adductor",sets:3,reps:"8 ea",rest:90,cue:"Groin strains epidemic in hockey. Prevention."},
]},
{day:"Tue",type:"Conditioning",label:"Shift Simulation",exercises:[
{name:"Assault Bike Interval",sets:12,reps:"45s max / 75s rest",rest:0,cue:"Mirrors exact shift duration and bench recovery."},
]},
{day:"Wed",type:"Strength",label:"Upper Pulling",exercises:[
{name:"Weighted Pull-Up",sets:5,reps:"3",rest:180,cue:"Board battles and puck protection."},
{name:"Pendlay Row",sets:4,reps:"4",rest:150,cue:"Dead stop. Explosive concentric."},
{name:"Face Pull",sets:3,reps:"15",rest:60,cue:"Shoulder health every session."},
]},
{day:"Thu",type:"Recovery",label:"Recovery + Groin",exercises:[
{name:"Bike Zone 1",sets:1,reps:"20 min",rest:0,cue:"Flush only."},
{name:"Hip and Groin Mobility",sets:1,reps:"15 min",rest:0,cue:"Copenhagen stretch 3 min each side."},
]},
{day:"Fri",type:"Strength",label:"Full Body Power",exercises:[
{name:"Hang Clean",sets:4,reps:"3",rest:180,cue:"Explosive. Log the weight."},
{name:"Sled Lateral Shuffle",sets:6,reps:"15m ea",rest:90,cue:"Closest simulation of skating push-off."},
]},
{day:"Sat",type:"Conditioning",label:"Speed Work",exercises:[
{name:"30m Sprint",sets:6,reps:"Full effort",rest:90,cue:"Full effort. Record times."},
{name:"Lateral Bound",sets:4,reps:"5 ea",rest:90,cue:"Stick the landing. Push with glute."},
]},
{day:"Sun",type:"Rest",label:"Full Rest",exercises:[{name:"Full Rest",sets:0,reps:"",rest:0,cue:""}]},
],
recovery:"Groin monitoring is critical. Any tightness = immediate Copenhagen protocol.",
retest:"Broad jump and weighted pull-up at Week 12.",
},
],
},
{
id:"volleyball", name:"Volleyball", abbr:"VB", color:"#FF9F0A",
tag:"ATP-PC dominant · Points are 3-8 seconds of explosive action",
qualities:["Approach jump height","Shoulder health","Bilateral explosiveness"],
biometricFocus:"Track patellar tendon pain (1-10) after every session. If >4, replace French contrast with isometric Spanish squats until pain resolves.",
baselineTests:[
{id:"approach_jump",name:"Approach Jump Height",unit:"inches",direction:"higher",
levels:[{l:"Elite",v:40},{l:"Advanced",v:33},{l:"Inter.",v:25},{l:"Beginner",v:18}],
protocol:"3-step approach, two-foot takeoff. Mark wall at peak. Measure above standing reach.",
why:"The approach jump wins volleyball - attacking and blocking."},
],
phases:[
{name:"French Contrast Jump Block",weeks:"8 Weeks Off-Season",color:"#0A84FF",
goal:"The most effective vertical jump protocol. Commit fully to every session.",
days:[
{day:"Mon",type:"Strength",label:"French Contrast Lower",exercises:[
{name:"Box Squat @85%",sets:4,reps:"3",rest:15,cue:"Heavy squat → depth jump → squat jump (30%) → reactive jump. 3-min rest after full round."},
{name:"Depth Jump",sets:4,reps:"3",rest:15,cue:"24in box. Step off. Minimum ground contact."},
{name:"Jump Squat (30%)",sets:4,reps:"3",rest:15,cue:"Light load. Maximum height intent."},
{name:"Reactive Jump",sets:4,reps:"5",rest:180,cue:"Continuous bounce. Minimize contact time."},
]},
{day:"Tue",type:"Recovery",label:"Shoulder Health",exercises:[
{name:"Band External Rotation",sets:3,reps:"15 ea",rest:45,cue:"Overhead sport. IR force must be balanced."},
{name:"Face Pull",sets:3,reps:"15",rest:45,cue:"Posterior shoulder every session."},
]},
{day:"Wed",type:"Strength",label:"Unilateral Lower",exercises:[
{name:"Bulgarian Split Squat",sets:3,reps:"8 ea",rest:120,cue:"Landing mechanics require single-leg strength."},
{name:"Single-Leg RDL",sets:3,reps:"8 ea",rest:90,cue:"Hamstring and hip stability."},
{name:"Lateral Bound",sets:4,reps:"5 ea",rest:90,cue:"Defensive digs. Explosive lateral push."},
]},
{day:"Thu",type:"Conditioning",label:"Court Agility",exercises:[
{name:"Spider Drill",sets:10,reps:"Full effort",rest:60,cue:"Timed. Court-specific multi-directional."},
{name:"Point Simulation Intervals",sets:20,reps:"8s max / 15s rest",rest:0,cue:"Mirrors exact point duration."},
]},
{day:"Fri",type:"Strength",label:"Upper Power",exercises:[
{name:"Single-Arm DB Press",sets:3,reps:"8 ea",rest:90,cue:"Serve is unilateral. Train it."},
{name:"Single-Leg Calf Raise",sets:3,reps:"20 ea",rest:60,cue:"Landing forces >5× BW. Achilles prep."},
]},
{day:"Sat",type:"Conditioning",label:"Scrimmage",exercises:[
{name:"Full Match Scrimmage",sets:4,reps:"15 min",rest:90,cue:"Full intensity. Every jump is training."},
]},
{day:"Sun",type:"Rest",label:"Full Rest",exercises:[{name:"Full Rest",sets:0,reps:"",rest:0,cue:""}]},
],
recovery:"Single-leg calf raise daily. Achilles and patellar tendon monitoring.",
retest:"Approach jump at end of Week 8.",
},
],
},
{
id:"wrestling", name:"Wrestling", abbr:"WR", color:"#FF375F",
tag:"Glycolytic + ATP-PC · Relative strength defines outcomes",
qualities:["Relative strength","Grip endurance","Anaerobic capacity"],
biometricFocus:"Track weight and composition daily during camp. If lean mass is dropping with weight cut, increase protein to 2.2g/kg and reduce cardio duration.",
baselineTests:[
{id:"towel_pullups",name:"Towel Pull-Ups",unit:"reps",direction:"higher",
levels:[{l:"Elite",v:20},{l:"Advanced",v:12},{l:"Inter.",v:6},{l:"Beginner",v:2}],
protocol:"Towel over bar. Grip towel ends. Pull chin above. Full extension each rep. To failure.",
why:"Grip-specific pulling strength - tests the exact failure mode of wrestling fatigue."},
],
phases:[
{name:"Off-Season Strength",weeks:"10 Weeks",color:"#0A84FF",
goal:"Build absolute strength in a caloric surplus. The bigger the base, the better the athlete.",
days:[
{day:"Mon",type:"Strength",label:"Max Lower",exercises:[
{name:"Power Clean",sets:5,reps:"3",rest:180,cue:"Triple extension is the takedown in a bar."},
{name:"Deadlift",sets:4,reps:"3",rest:240,cue:"Max effort. Log the weight."},
{name:"Squat",sets:3,reps:"5",rest:180,cue:"Below parallel. Record weight weekly."},
]},
{day:"Tue",type:"Conditioning",label:"GPP",exercises:[
{name:"Sandbag Shouldering",sets:6,reps:"5 ea",rest:60,cue:"Irregular load. Closest sim to lifting a person."},
{name:"Farmer Carry",sets:4,reps:"40m",rest:90,cue:"Grip endurance. Heavy."},
]},
{day:"Wed",type:"Strength",label:"Upper Pulling",exercises:[
{name:"Towel Pull-Up",sets:5,reps:"Max",rest:120,cue:"Log reps. Grip-specific."},
{name:"Pendlay Row",sets:4,reps:"4",rest:150,cue:"Power pull from dead stop."},
{name:"Wrestler's Bridge",sets:3,reps:"30s",rest:60,cue:"Neck and spine strength for pin prevention."},
]},
{day:"Thu",type:"Conditioning",label:"Aerobic Base",exercises:[
{name:"Easy Run or Bike",sets:1,reps:"30 min",rest:0,cue:"Aerobic base for repeated match capacity."},
]},
{day:"Fri",type:"Strength",label:"Full Body Power",exercises:[
{name:"Hang Clean",sets:4,reps:"3",rest:180,cue:"Explosion from clinch positions."},
{name:"Suitcase Carry",sets:4,reps:"30m ea",rest:90,cue:"Anti-lateral core. Takedown defense."},
]},
{day:"Sat",type:"Conditioning",label:"Wrestling Work",exercises:[
{name:"2-Min Scramble Drill",sets:8,reps:"2 min",rest:60,cue:"Shadow or live. Full effort."},
]},
{day:"Sun",type:"Rest",label:"Full Rest",exercises:[{name:"Full Rest",sets:0,reps:"",rest:0,cue:"Eat above maintenance. Building the base."}]},
],
recovery:"Eat above maintenance in off-season. Combining deficit with high volume causes muscle loss.",
retest:"Towel pull-up and deadlift 1RM at Week 10.",
},
],
},
{
id:"rugby", name:"Rugby", abbr:"RG", color:"#2ECC71",
tag:"Aerobic + Glycolytic · 80 continuous minutes of contact",
qualities:["Contact strength","Scrummaging power","Aerobic capacity"],
biometricFocus:"Track body mass weekly. If dropping during in-season, increase caloric intake - losing mass means losing scrum power.",
baselineTests:[
{id:"squat_bw",name:"Squat / BW Ratio",unit:"× BW",direction:"higher",
levels:[{l:"Elite",v:2.0},{l:"Advanced",v:1.7},{l:"Inter.",v:1.4},{l:"Beginner",v:1.0}],
protocol:"Work to max back squat below parallel. Divide by bodyweight.",
why:"Scrummaging power. 8 people pushing against you - bilateral leg force is the predictor."},
],
phases:[
{name:"Strength Base",weeks:"10 Weeks Off-Season",color:"#0A84FF",
goal:"Maximum strength and aerobic base. The foundation of every physical quality in rugby.",
days:[
{day:"Mon",type:"Strength",label:"Max Strength",exercises:[
{name:"Back Squat",sets:5,reps:"3",rest:240,cue:"Log the weight. Most important metric."},
{name:"Trap Bar Deadlift",sets:4,reps:"4",rest:180,cue:"Power output. Explode from the floor."},
{name:"Sled Push",sets:6,reps:"20m",rest:90,cue:"Scrum simulation. Lean into it."},
{name:"Neck Harness",sets:3,reps:"15 ea",rest:60,cue:"Contact sport without helmets. Mandatory."},
]},
{day:"Tue",type:"Conditioning",label:"Aerobic Run",exercises:[
{name:"Zone 2 Run",sets:1,reps:"40 min",rest:0,cue:"Aerobic base for 80-min match."},
]},
{day:"Wed",type:"Strength",label:"Upper Strength",exercises:[
{name:"Bench Press",sets:5,reps:"3",rest:180,cue:"Scrum and tackle strength."},
{name:"Weighted Pull-Up",sets:5,reps:"3",rest:180,cue:"Tackle and ball-carry control."},
{name:"Power Clean",sets:4,reps:"3",rest:180,cue:"Triple extension. Lineout jump."},
]},
{day:"Thu",type:"Recovery",label:"Recovery",exercises:[
{name:"Bike Flush",sets:1,reps:"20 min",rest:0,cue:"Easy. No intensity."},
]},
{day:"Fri",type:"Conditioning",label:"Power + Conditioning",exercises:[
{name:"Hang Clean",sets:4,reps:"3",rest:180,cue:"Explosive."},
{name:"400m Repeat",sets:4,reps:"1",rest:180,cue:"90% effort. Late-match lactate tolerance."},
]},
{day:"Sat",type:"Conditioning",label:"Long Run",exercises:[
{name:"Long Run",sets:1,reps:"50 min",rest:0,cue:"Easy pace. Build to 60 min by Week 6."},
]},
{day:"Sun",type:"Rest",label:"Full Rest",exercises:[{name:"Full Rest",sets:0,reps:"",rest:0,cue:""}]},
],
recovery:"No heavy lifting 2 days before contact sessions.",
retest:"Squat 1RM and Yo-Yo IR1 at Week 10.",
},
],
},
];