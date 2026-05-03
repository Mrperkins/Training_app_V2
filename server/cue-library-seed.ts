// Curated default cue library — voice lines for AI Video Coach + camera
// assessments. Channels: "browser" for zero-latency cues (counts, "Begin"),
// "ai" for tone-sensitive lines (setup, motivational, form, complete).
// Triggers: setup, intro, start, rep, final-rep, complete, rest-end,
// motivational, compensation:<key>, step:<idx>, outro.

import type { InsertCueLibraryEntry } from "@shared/schema";

// Loosened from `Omit<InsertCueLibraryEntry, "sequence">` because the
// zod-generated insert type narrows `channel` to the CueChannel union;
// inline literals here aren't auto-narrowed by TS, and casting every
// row would be noise. Runtime values are validated by upsert callers.
type SeedCue = {
  trigger: string;
  text: string;
  channel?: string;
  sequence?: number;
  enabled?: boolean;
  cueKey?: string | null;
  notes?: string | null;
};

// ---------- Helpers ----------------------------------------------------------------------------

function expand(contextKey: string, cues: SeedCue[]): InsertCueLibraryEntry[] {
  // Auto-assign sequence per (trigger) within the context so authors don't
  // have to count by hand.
  const counter = new Map<string, number>();
  return cues.map((c) => {
    const seq = c.sequence ?? counter.get(c.trigger) ?? 0;
    counter.set(c.trigger, seq + 1);
    return {
      contextKey,
      trigger: c.trigger,
      sequence: seq,
      text: c.text,
      channel: c.channel ?? "ai",
      enabled: c.enabled ?? true,
      cueKey: c.cueKey ?? null,
      notes: c.notes ?? null,
    } as InsertCueLibraryEntry;
  });
}

// Common rep-count cues used by every standard exercise context. The cue
// engine interpolates `${n}` for the live count, so we store the template
// once per context.
function standardRepCounts(contextKey: string): InsertCueLibraryEntry[] {
  return expand(contextKey, [
    { trigger: "rep", text: "${n}", channel: "browser", cueKey: "rep.count" },
    { trigger: "final-rep", text: "Three more", channel: "browser", cueKey: "final.three" },
    { trigger: "final-rep", text: "Two more, push through", channel: "browser", cueKey: "final.two" },
    { trigger: "final-rep", text: "Last one — finish strong", channel: "browser", cueKey: "final.one" },
    { trigger: "rest-end", text: "Rest complete — ready when you are", channel: "ai", cueKey: "rest.end" },
  ]);
}

// ---------- Default exercise (catch-all) -------------------------------------------------------

const exerciseDefault: InsertCueLibraryEntry[] = [
  ...standardRepCounts("exercise:default"),
  ...expand("exercise:default", [
    { trigger: "setup", text: "Step back so I can see your full body, then tap Start when you're ready.", channel: "ai" },
    { trigger: "start", text: "Begin when ready.", channel: "ai" },
    { trigger: "complete", text: "Set complete. Nice work.", channel: "ai" },
    { trigger: "motivational", text: "Stay tight, breathe steady." },
    { trigger: "motivational", text: "Smooth and controlled — you've got this." },
    { trigger: "motivational", text: "Own the rep. Keep the pace." },
  ]),
];

// ---------- Squat ------------------------------------------------------------------------------

const exerciseSquat: InsertCueLibraryEntry[] = [
  ...standardRepCounts("exercise:squat"),
  ...expand("exercise:squat", [
    { trigger: "setup", text: "Stand with feet shoulder-width, toes slightly out. Step back so I can see your whole body from the side.", channel: "ai" },
    { trigger: "start", text: "Three deep breaths, set your stance — and go.", channel: "ai" },
    { trigger: "complete", text: "Good set. Stand tall and breathe.", channel: "ai" },
    { trigger: "motivational", text: "Chest up, drive through your heels." },
    { trigger: "motivational", text: "Sit between your hips — find the depth." },
    { trigger: "motivational", text: "Brace, knees out, ride it down." },
    { trigger: "compensation:knee-valgus", text: "Push your knees out — track them over your toes.", channel: "ai", cueKey: "knee-valgus.primary" },
    { trigger: "compensation:depth", text: "Sit a little deeper — hips below the knee.", channel: "ai", cueKey: "depth.primary" },
    { trigger: "compensation:torso-lean", text: "Chest up — keep the torso tall.", channel: "ai", cueKey: "torso.primary" },
  ]),
];

// ---------- Bench press ------------------------------------------------------------------------

const exerciseBench: InsertCueLibraryEntry[] = [
  ...standardRepCounts("exercise:bench-press"),
  ...expand("exercise:bench-press", [
    { trigger: "setup", text: "Set up with shoulder blades pulled together and feet planted. Side-camera angle works best.", channel: "ai" },
    { trigger: "start", text: "Take your breath, brace, and unrack.", channel: "ai" },
    { trigger: "complete", text: "Solid pressing. Rack it safe.", channel: "ai" },
    { trigger: "motivational", text: "Tuck the elbows, drive the bar." },
    { trigger: "motivational", text: "Touch and go — full range, full control." },
    { trigger: "compensation:bar-path", text: "Keep the bar path straight — wrists stacked over elbows." },
    { trigger: "compensation:elbow-flare", text: "Tuck your elbows a touch — protect the shoulders." },
  ]),
];

// ---------- Deadlift ---------------------------------------------------------------------------

const exerciseDeadlift: InsertCueLibraryEntry[] = [
  ...standardRepCounts("exercise:deadlift"),
  ...expand("exercise:deadlift", [
    { trigger: "setup", text: "Bar over mid-foot, hips set, lats engaged. Side angle so I can read your spine.", channel: "ai" },
    { trigger: "start", text: "Take the slack out, then push the floor away.", channel: "ai" },
    { trigger: "complete", text: "Strong pulls. Reset between reps.", channel: "ai" },
    { trigger: "motivational", text: "Lats tight, push the floor." },
    { trigger: "motivational", text: "Hips and shoulders rise together." },
    { trigger: "compensation:rounded-back", text: "Set your back — neutral spine before the pull." },
    { trigger: "compensation:hip-shoot", text: "Don't shoot the hips — chest and hips rise as one." },
  ]),
];

// ---------- RDL --------------------------------------------------------------------------------

const exerciseRdl: InsertCueLibraryEntry[] = [
  ...standardRepCounts("exercise:rdl"),
  ...expand("exercise:rdl", [
    { trigger: "setup", text: "Soft knees, dumbbells or bar at the hips. Side angle, please.", channel: "ai" },
    { trigger: "start", text: "Push your hips back — feel the hamstrings load.", channel: "ai" },
    { trigger: "complete", text: "Beautiful hinge. Stand tall and squeeze.", channel: "ai" },
    { trigger: "motivational", text: "Hinge at the hip, keep the bar close." },
    { trigger: "motivational", text: "Hamstrings drive the pattern." },
    { trigger: "compensation:knee-bend", text: "Keep that knee angle — only soft bend, hinge from the hip." },
    { trigger: "compensation:rounded-back", text: "Long spine — chest proud through the hinge." },
  ]),
];

// ---------- Overhead press ---------------------------------------------------------------------

const exerciseOhp: InsertCueLibraryEntry[] = [
  ...standardRepCounts("exercise:overhead-press"),
  ...expand("exercise:overhead-press", [
    { trigger: "setup", text: "Bar across the shoulders, ribs down, glutes squeezed. Face the camera so I can see both arms.", channel: "ai" },
    { trigger: "start", text: "Brace the core and press straight up.", channel: "ai" },
    { trigger: "complete", text: "Good pressing. Set it down with control.", channel: "ai" },
    { trigger: "motivational", text: "Bar over the shoulders, head through the window." },
    { trigger: "motivational", text: "Long arms at the top — full lockout." },
    { trigger: "compensation:lumbar-extension", text: "Ribs down, glutes tight — don't lean back." },
    { trigger: "compensation:bar-path", text: "Press straight up — don't loop the bar around your face." },
  ]),
];

// ---------- Row --------------------------------------------------------------------------------

const exerciseRow: InsertCueLibraryEntry[] = [
  ...standardRepCounts("exercise:row"),
  ...expand("exercise:row", [
    { trigger: "setup", text: "Hinge at the hips, flat back, arms long. Side angle works best.", channel: "ai" },
    { trigger: "start", text: "Drive the elbows back to your hips.", channel: "ai" },
    { trigger: "complete", text: "Set complete. Reset your hinge.", channel: "ai" },
    { trigger: "motivational", text: "Pull with the back, not the biceps." },
    { trigger: "motivational", text: "Squeeze the shoulder blades." },
    { trigger: "compensation:torso-swing", text: "Lock the torso — let the elbows do the work." },
  ]),
];

// ---------- Pull-up ----------------------------------------------------------------------------

const exercisePullup: InsertCueLibraryEntry[] = [
  ...standardRepCounts("exercise:pullup"),
  ...expand("exercise:pullup", [
    { trigger: "setup", text: "Dead hang to start, full extension. Front camera angle.", channel: "ai" },
    { trigger: "start", text: "Pull yourself to the bar — chest up.", channel: "ai" },
    { trigger: "complete", text: "Strong pulls. Take a breath.", channel: "ai" },
    { trigger: "motivational", text: "Pull the elbows down to your hips." },
    { trigger: "motivational", text: "All the way down between reps — full ROM." },
    { trigger: "compensation:body-sway", text: "Kill the kip — hollow body and pull." },
  ]),
];

// ---------- Push-up ----------------------------------------------------------------------------

const exercisePushup: InsertCueLibraryEntry[] = [
  ...standardRepCounts("exercise:push-up"),
  ...expand("exercise:push-up", [
    { trigger: "setup", text: "Hands under shoulders, body in one line, glutes squeezed. Side angle.", channel: "ai" },
    { trigger: "start", text: "Brace tight — let's go.", channel: "ai" },
    { trigger: "complete", text: "Crisp set. Shake it out.", channel: "ai" },
    { trigger: "motivational", text: "Chest to the floor — full range." },
    { trigger: "motivational", text: "Plank position from heels to head." },
    { trigger: "compensation:hip-sag", text: "Squeeze your glutes — keep the hips in line." },
  ]),
];

// ---------- Lunge / split squat ----------------------------------------------------------------

const exerciseLunge: InsertCueLibraryEntry[] = [
  ...standardRepCounts("exercise:lunge"),
  ...expand("exercise:lunge", [
    { trigger: "setup", text: "Step into a long stance, torso tall.", channel: "ai" },
    { trigger: "start", text: "Lower the back knee to the floor with control.", channel: "ai" },
    { trigger: "complete", text: "Good legs. Stand tall.", channel: "ai" },
    { trigger: "motivational", text: "Front knee tracks over the foot." },
    { trigger: "motivational", text: "Drive through the front heel." },
    { trigger: "compensation:knee-cave", text: "Push the front knee out — track it over the toes." },
  ]),
];

const exerciseSplitSquat: InsertCueLibraryEntry[] = [
  ...standardRepCounts("exercise:split-squat"),
  ...expand("exercise:split-squat", [
    { trigger: "setup", text: "Long split stance, weight on the front heel.", channel: "ai" },
    { trigger: "start", text: "Lower under control — back knee toward the floor.", channel: "ai" },
    { trigger: "complete", text: "Solid. Switch sides when ready.", channel: "ai" },
    { trigger: "motivational", text: "Stay tall, drive through the front leg." },
  ]),
];

const exerciseBulgarianSplitSquat: InsertCueLibraryEntry[] = [
  ...standardRepCounts("exercise:bulgarian-split-squat"),
  ...expand("exercise:bulgarian-split-squat", [
    { trigger: "setup", text: "Rear foot on the bench, plenty of stance length.", channel: "ai" },
    { trigger: "start", text: "Sink straight down — load the front leg.", channel: "ai" },
    { trigger: "complete", text: "Brutal but clean — well done.", channel: "ai" },
    { trigger: "motivational", text: "Tall torso, vertical shin." },
  ]),
];

// ---------- Hip thrust / glute bridge ----------------------------------------------------------

const exerciseHipThrust: InsertCueLibraryEntry[] = [
  ...standardRepCounts("exercise:hip-thrust"),
  ...expand("exercise:hip-thrust", [
    { trigger: "setup", text: "Shoulder blades on the bench, feet flat, chin tucked.", channel: "ai" },
    { trigger: "start", text: "Drive the hips up to lockout.", channel: "ai" },
    { trigger: "complete", text: "Strong glutes. Lower under control.", channel: "ai" },
    { trigger: "motivational", text: "Squeeze at the top — pause and lock out." },
    { trigger: "compensation:lumbar-extension", text: "Ribs down — finish with the glutes, not the low back." },
  ]),
];

const exerciseGluteBridge: InsertCueLibraryEntry[] = [
  ...standardRepCounts("exercise:glute-bridge"),
  ...expand("exercise:glute-bridge", [
    { trigger: "setup", text: "Lay flat, feet close to your hips.", channel: "ai" },
    { trigger: "start", text: "Press the heels down and lift the hips.", channel: "ai" },
    { trigger: "complete", text: "Nicely done.", channel: "ai" },
    { trigger: "motivational", text: "Squeeze the glutes at the top — full lockout." },
  ]),
];

// ---------- Calf raise / lateral raise / curl / triceps ext / hanging leg raise / plank --------

const exerciseCalfRaise: InsertCueLibraryEntry[] = [
  ...standardRepCounts("exercise:calf-raise"),
  ...expand("exercise:calf-raise", [
    { trigger: "setup", text: "Stand tall, balls of the feet on the platform.", channel: "ai" },
    { trigger: "start", text: "Up onto the toes — pause, then lower slow.", channel: "ai" },
    { trigger: "complete", text: "Calves cooked. Stretch them out.", channel: "ai" },
    { trigger: "motivational", text: "Pause at the top — full plantarflexion." },
  ]),
];

const exerciseLateralRaise: InsertCueLibraryEntry[] = [
  ...standardRepCounts("exercise:lateral-raise"),
  ...expand("exercise:lateral-raise", [
    { trigger: "setup", text: "Slight forward lean, soft elbow bend, dumbbells at the hips.", channel: "ai" },
    { trigger: "start", text: "Lead with the elbows — out to shoulder height.", channel: "ai" },
    { trigger: "complete", text: "Good shoulders. Shake them out.", channel: "ai" },
    { trigger: "motivational", text: "Lead with the elbow, not the wrist." },
    { trigger: "compensation:shrug", text: "Drop the traps — lift from the side delt, not the neck." },
  ]),
];

const exerciseCurl: InsertCueLibraryEntry[] = [
  ...standardRepCounts("exercise:curl"),
  ...expand("exercise:curl", [
    { trigger: "setup", text: "Elbows pinned to the sides, palms up.", channel: "ai" },
    { trigger: "start", text: "Curl up — squeeze at the top.", channel: "ai" },
    { trigger: "complete", text: "Good arms. Stretch and recover.", channel: "ai" },
    { trigger: "motivational", text: "No swing — let the biceps do the work." },
  ]),
];

const exerciseTricepsExt: InsertCueLibraryEntry[] = [
  ...standardRepCounts("exercise:triceps-extension"),
  ...expand("exercise:triceps-extension", [
    { trigger: "setup", text: "Elbows tucked, upper arms locked in place.", channel: "ai" },
    { trigger: "start", text: "Extend at the elbow — lock out at the bottom.", channel: "ai" },
    { trigger: "complete", text: "Triceps lit. Nice work.", channel: "ai" },
    { trigger: "motivational", text: "Only the elbow moves." },
  ]),
];

const exerciseStepUp: InsertCueLibraryEntry[] = [
  ...standardRepCounts("exercise:step-up"),
  ...expand("exercise:step-up", [
    { trigger: "setup", text: "Whole foot on the box, torso tall.", channel: "ai" },
    { trigger: "start", text: "Drive through the working leg — stand all the way up.", channel: "ai" },
    { trigger: "complete", text: "Good legs. Switch sides.", channel: "ai" },
    { trigger: "motivational", text: "Drive from the working leg, not the trailing foot." },
  ]),
];

const exercisePlank: InsertCueLibraryEntry[] = [
  ...expand("exercise:plank", [
    { trigger: "setup", text: "Elbows under shoulders, forearms flat, body in one line.", channel: "ai" },
    { trigger: "start", text: "Brace, glutes squeezed — hold the position.", channel: "ai" },
    { trigger: "rep", text: "${n}", channel: "browser", cueKey: "rep.count" },
    { trigger: "complete", text: "Hold complete. Release down slow.", channel: "ai" },
    { trigger: "motivational", text: "Glutes squeezed, ribs pulled to hips." },
    { trigger: "motivational", text: "Half-way — keep the line." },
    { trigger: "compensation:hip-sag", text: "Lift the hips — body straight from heels to head.", channel: "ai" },
  ]),
];

const exerciseHangingLegRaise: InsertCueLibraryEntry[] = [
  ...standardRepCounts("exercise:hanging-leg-raise"),
  ...expand("exercise:hanging-leg-raise", [
    { trigger: "setup", text: "Dead hang, shoulders packed, core braced.", channel: "ai" },
    { trigger: "start", text: "Curl the pelvis up — bring the knees to the chest.", channel: "ai" },
    { trigger: "complete", text: "Crushed it.", channel: "ai" },
    { trigger: "motivational", text: "Lift with the abs, not momentum." },
  ]),
];

// ---------- ASSESSMENT: NASM OPT (postural) ----------------------------------------------------

const assessmentNasm: InsertCueLibraryEntry[] = expand("assessment:nasm_opt", [
  { trigger: "setup",
    text: "We're about to scan your standing posture. Set your phone on a tripod about six feet away, full body in frame, then step into the middle.",
    channel: "ai", cueKey: "nasm.setup" },
  { trigger: "setup",
    text: "Hands relaxed by your sides, feet shoulder-width, eyes forward.",
    channel: "ai", cueKey: "nasm.setup.position" },
  { trigger: "start",
    text: "Hold still — I'll watch you for eight seconds and call out anything I notice.",
    channel: "ai", cueKey: "nasm.start" },
  { trigger: "complete",
    text: "Scan complete. Nice and steady. Pull up the results to review or override anything you'd like.",
    channel: "ai", cueKey: "nasm.complete" },
  { trigger: "motivational",
    text: "Stay tall — eyes on the horizon." },
  // Compensation cues — keys match nasmFromPose() flag ids.
  { trigger: "compensation:feetTurnOut",
    text: "Your feet are turning out — try a slight inward toe rotation.",
    channel: "ai", cueKey: "nasm.feetTurnOut" },
  { trigger: "compensation:kneesMoveInward",
    text: "I see your knees drifting inward. Drive them out over your toes.",
    channel: "ai", cueKey: "nasm.kneesMoveInward" },
  { trigger: "compensation:excessiveForwardLean",
    text: "You're leaning forward — try to stack your shoulders over your hips.",
    channel: "ai", cueKey: "nasm.excessiveForwardLean" },
  { trigger: "compensation:lowBackArches",
    text: "Low back is arching. Tuck the ribs and squeeze the glutes lightly.",
    channel: "ai", cueKey: "nasm.lowBackArches" },
  { trigger: "compensation:headForward",
    text: "Head's drifting forward of the shoulders — pull the chin straight back.",
    channel: "ai", cueKey: "nasm.headForward" },
  { trigger: "compensation:shouldersElevate",
    text: "Your shoulders are elevated — drop them away from your ears.",
    channel: "ai", cueKey: "nasm.shouldersElevate" },
  { trigger: "compensation:asymmetricalShift",
    text: "I'm seeing an asymmetrical weight shift. Even out the load between your feet.",
    channel: "ai", cueKey: "nasm.asymmetricalShift" },
  { trigger: "compensation:armsFallForward",
    text: "Your arms are falling forward — try to reach straight up.",
    channel: "ai", cueKey: "nasm.armsFallForward" },
]);

// ---------- ASSESSMENT: FMS (parent + per-pattern) ---------------------------------------------

const assessmentFms: InsertCueLibraryEntry[] = expand("assessment:fms", [
  { trigger: "setup",
    text: "We're going to walk through seven movement screens. Set up your phone six feet back so I can see your full body.",
    channel: "ai", cueKey: "fms.setup" },
  { trigger: "start",
    text: "Hold each position when I call it out. I'll record the whole sequence and score it at the end.",
    channel: "ai", cueKey: "fms.start" },
  { trigger: "complete",
    text: "All seven movements captured. Pull up the scoring panel to review.",
    channel: "ai", cueKey: "fms.complete" },
  { trigger: "motivational",
    text: "Take your time — quality over speed." },
]);

// FMS per-pattern intros — used as `step:N` so the AiVisionScan flow can
// call the correct cue at the right segment of the timer.
const FMS_PATTERN_CUES: Array<{ pattern: string; setup: string; perfect: string }> = [
  { pattern: "deepSquat",
    setup: "Deep Squat. Stand with feet shoulder-width and reach overhead. Squat as deep as you can with your heels down.",
    perfect: "Perfect rep: hips below knees, torso upright, arms stay overhead, heels down." },
  { pattern: "hurdleStep",
    setup: "Hurdle Step. Lift one knee high to the chest, alternate slowly.",
    perfect: "Hips, knees, and ankles aligned, torso vertical, foot clears cleanly." },
  { pattern: "inlineLunge",
    setup: "Inline Lunge. Step forward into a lunge, knee tracks over the foot.",
    perfect: "Both feet on the line, torso upright, back knee touches behind the front heel." },
  { pattern: "shoulderMobility",
    setup: "Shoulder Mobility. Reach one hand over the shoulder, the other up the back. Switch sides.",
    perfect: "Fists end within one hand-length on both sides." },
  { pattern: "alr",
    setup: "Active Straight-Leg Raise. Lay supine and lift one leg as high as you can.",
    perfect: "Raised ankle passes the mid-thigh of the down leg, knees stay straight." },
  { pattern: "trunkPushup",
    setup: "Trunk Push-up. Hold a push-up position, lower and press up keeping the body in one line.",
    perfect: "Body lifts as one piece, no hip sag." },
  { pattern: "rotaryStability",
    setup: "Rotary Stability. On hands and knees, extend opposite arm and leg, hold briefly.",
    perfect: "Same-side arm and leg touch elbow-to-knee under the body, no wobble." },
];

// Each FMS sub-pattern is its own context (`assessment:fms:<pattern>`),
// activated by AiVisionScan when it advances to that pattern's step. The
// per-step context-change fires `start`, so the per-pattern setup line is
// the `start` cue here (not `step:0` — that convention is for multi-step
// cues sharing a single context, e.g. Y-Balance directions).
const assessmentFmsPatterns: InsertCueLibraryEntry[] = FMS_PATTERN_CUES.flatMap((p) =>
  expand(`assessment:fms:${p.pattern}`, [
    { trigger: "start", text: p.setup, channel: "ai", cueKey: `fms.${p.pattern}.setup` },
    { trigger: "complete", text: `${p.pattern} captured. Resetting.`, channel: "browser", cueKey: `fms.${p.pattern}.complete` },
    { trigger: "motivational", text: p.perfect, channel: "ai", cueKey: `fms.${p.pattern}.aim` },
  ]),
);

// ---------- ASSESSMENT: Y-Balance --------------------------------------------------------------

const YB_DIRECTION_CUES = [
  { idx: 0, text: "Stand on your LEFT leg. Reach your RIGHT foot forward as far as you can. Hold the reach." },
  { idx: 1, text: "Stand on your LEFT leg. Reach your RIGHT foot back and inward, behind the support leg." },
  { idx: 2, text: "Stand on your LEFT leg. Reach your RIGHT foot back and outward, behind the support leg." },
  { idx: 3, text: "Switch — stand on your RIGHT leg. Reach your LEFT foot forward as far as you can." },
  { idx: 4, text: "Stand on your RIGHT leg. Reach your LEFT foot back and inward." },
  { idx: 5, text: "Stand on your RIGHT leg. Reach your LEFT foot back and outward. Last one — give it everything." },
];

const assessmentYBalance: InsertCueLibraryEntry[] = [
  ...expand("assessment:y_balance", [
    { trigger: "setup",
      text: "Y-Balance test. Six reaches total — three on each leg. Stand barefoot at the center, hands on hips, six feet back from the camera.",
      channel: "ai", cueKey: "yb.setup" },
    { trigger: "start",
      text: "I'll cue each reach. Touch as far as you can, then return to center.",
      channel: "ai", cueKey: "yb.start" },
    { trigger: "complete",
      text: "All six reaches captured. Confirm the centimeter values on the next screen.",
      channel: "ai", cueKey: "yb.complete" },
    { trigger: "motivational", text: "Slow control beats a long unstable reach." },
    { trigger: "motivational", text: "Stay tall — only the reaching foot moves." },
  ]),
  ...YB_DIRECTION_CUES.flatMap((c) =>
    expand("assessment:y_balance", [
      { trigger: `step:${c.idx}`, text: c.text, channel: "ai", cueKey: `yb.dir.${c.idx}` },
    ]),
  ),
];

// ---------- ASSESSMENT: ROM --------------------------------------------------------------------

const assessmentRom: InsertCueLibraryEntry[] = expand("assessment:rom", [
  { trigger: "setup",
    text: "Range-of-motion scan. Stand side-on so I can see your whole body. The scan runs about ten seconds.",
    channel: "ai", cueKey: "rom.setup" },
  { trigger: "start",
    text: "Slowly raise both arms overhead, then bring your left knee to your chest, then your right. Hold each at the top.",
    channel: "ai", cueKey: "rom.start" },
  { trigger: "complete",
    text: "Captured. I'll estimate the angles — you can refine the degrees on the next screen.",
    channel: "ai", cueKey: "rom.complete" },
  { trigger: "motivational", text: "Slow and controlled — find your true end range." },
]);

// ---------- INTRO ------------------------------------------------------------------------------

const generalIntro: InsertCueLibraryEntry[] = expand("system:intro", [
  { trigger: "intro",
    text: "Hi! I'll be talking you through this session. Pop your phone on a tripod or a stable surface, put your headphones in, and step back so I can see you. Tap continue when you're ready.",
    channel: "ai", cueKey: "intro.welcome" },
]);

// ---------- All seeds --------------------------------------------------------------------------

export const SEED_CUE_LIBRARY: InsertCueLibraryEntry[] = [
  ...exerciseDefault,
  ...exerciseSquat,
  ...exerciseBench,
  ...exerciseDeadlift,
  ...exerciseRdl,
  ...exerciseOhp,
  ...exerciseRow,
  ...exercisePullup,
  ...exercisePushup,
  ...exerciseLunge,
  ...exerciseSplitSquat,
  ...exerciseBulgarianSplitSquat,
  ...exerciseHipThrust,
  ...exerciseGluteBridge,
  ...exerciseCalfRaise,
  ...exerciseLateralRaise,
  ...exerciseCurl,
  ...exerciseTricepsExt,
  ...exerciseStepUp,
  ...exercisePlank,
  ...exerciseHangingLegRaise,
  ...assessmentNasm,
  ...assessmentFms,
  ...assessmentFmsPatterns,
  ...assessmentYBalance,
  ...assessmentRom,
  ...generalIntro,
];
