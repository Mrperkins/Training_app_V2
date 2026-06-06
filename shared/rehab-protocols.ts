// PT Coach — guided recovery protocol library.
//
// This is the NON-LICENSED "Recovery Coach": it routes an athlete's reported
// pain/injury into a phased, PT-style recovery path (corrective work, mobility,
// recovery actions) with explicit progression criteria and red-flag warnings.
// It is educational guidance, NOT medical care, and every surface that renders
// it MUST show SAFETY_DISCLAIMER and honour the red-flag escalation.
//
// Protocol content follows conventional sports-medicine staging (acute →
// subacute → return-to-train) and well-established corrective/mobility drills.
// It deliberately stays conservative and never prescribes loading that should
// require hands-on assessment.

import type { PainBodyLocation } from "./schema";

export const SAFETY_DISCLAIMER =
  "This Recovery Coach offers general educational guidance, not a medical " +
  "diagnosis or treatment. It does not replace a licensed physical therapist " +
  "or physician. Stop any movement that sharply increases pain, and seek " +
  "professional care if symptoms are severe, worsening, or include any red flag below.";

// Universal "stop and get assessed" signals — shown on every protocol and
// mirrored from the pain-triage red-flag screen so the two never disagree.
export const UNIVERSAL_RED_FLAGS = [
  "Numbness, tingling, or weakness that spreads down a limb",
  "Loss of bladder or bowel control, or numbness around the groin/saddle area",
  "Pain that wakes you at night or is unrelenting at rest",
  "Pain following a significant fall, collision, or trauma",
  "Fever, unexplained weight loss, or feeling generally unwell with the pain",
  "Severe pain (8+/10) that does not ease with rest over several days",
];

export type RehabPhaseKey = "acute" | "subacute" | "return";
export const REHAB_PHASE_KEYS: RehabPhaseKey[] = ["acute", "subacute", "return"];
export const REHAB_PHASE_LABELS: Record<RehabPhaseKey, string> = {
  acute: "Calm It Down",
  subacute: "Rebuild",
  return: "Return to Train",
};

export type RehabDrill = {
  name: string;
  /** Prescription, e.g. "2 × 10 slow" or "3 × 30 s hold". */
  dose: string;
  /** One-line coaching cue. */
  cue: string;
};

export type RehabPhase = {
  key: RehabPhaseKey;
  /** Plain-language goal of this phase. */
  goal: string;
  /** Rough time-in-phase guidance (not a guarantee). */
  durationGuide: string;
  /** Corrective / strengthening movements. */
  exercises: RehabDrill[];
  /** Mobility / stretch drills. */
  stretches: RehabDrill[];
  /** Recovery actions (load management, modalities). */
  recovery: string[];
  /** Objective criteria to graduate to the next phase. */
  progressionCriteria: string[];
};

export type RegionKey = "lower_back" | "knee" | "shoulder" | "ankle_foot" | "neck";

export type RehabProtocol = {
  region: RegionKey;
  title: string;
  /** Common patterns this path is appropriate for (educational only). */
  commonPatterns: string[];
  /** Lifts/movements to lay off while in the early phases. */
  avoidWhileAcute: string[];
  /** Region-specific escalation cues (in addition to UNIVERSAL_RED_FLAGS). */
  redFlags: string[];
  phases: RehabPhase[];
};

// Which PainBodyLocation values feed each protocol region (top-5 v1 library).
const LOCATION_TO_REGION: Partial<Record<PainBodyLocation, RegionKey>> = {
  lower_back: "lower_back",
  knee_left: "knee",
  knee_right: "knee",
  shoulder_left: "shoulder",
  shoulder_right: "shoulder",
  ankle_foot_left: "ankle_foot",
  ankle_foot_right: "ankle_foot",
  neck: "neck",
};

export function regionForLocation(loc: PainBodyLocation): RegionKey | null {
  return LOCATION_TO_REGION[loc] ?? null;
}

export const REHAB_PROTOCOLS: Record<RegionKey, RehabProtocol> = {
  lower_back: {
    region: "lower_back",
    title: "Lower-Back Recovery Path",
    commonPatterns: ["Non-specific low-back strain", "Stiffness after heavy hinging/lifting", "Flexion-sensitive ache"],
    avoidWhileAcute: ["Heavy deadlifts", "Loaded spinal flexion (sit-ups, weighted toe-touches)", "Max-effort good mornings"],
    redFlags: [
      "Pain shooting below the knee, or foot weakness ('foot drop')",
      "Numbness in the groin/saddle area or bladder/bowel changes — seek urgent care",
    ],
    phases: [
      {
        key: "acute",
        goal: "Settle symptoms and restore pain-free neutral-spine movement.",
        durationGuide: "Days 1–4 (until easing toward <4/10).",
        exercises: [
          { name: "Pelvic tilt", dose: "2 × 10 slow", cue: "Gently flatten and arch the low back within a comfortable range." },
          { name: "Glute bridge (bodyweight)", dose: "2 × 10", cue: "Squeeze glutes, ribs down, no low-back arching." },
          { name: "Bird-dog", dose: "2 × 8/side", cue: "Move from the hip/shoulder, keep the spine still and level." },
        ],
        stretches: [
          { name: "Cat-cow", dose: "2 × 8 cycles", cue: "Slow, breathe, stay in a comfortable range." },
          { name: "Supine knee-to-chest", dose: "3 × 20 s/side", cue: "Gentle — should relieve, not provoke." },
        ],
        recovery: ["Keep walking little-and-often (5–10 min)", "Avoid prolonged sitting >30 min", "Heat for comfort before movement"],
        progressionCriteria: ["Pain trending under 4/10", "Can sit-to-stand and walk without sharp pain", "No new leg symptoms"],
      },
      {
        key: "subacute",
        goal: "Rebuild trunk endurance and hip strength to offload the spine.",
        durationGuide: "Roughly 1–2 weeks.",
        exercises: [
          { name: "Dead bug", dose: "3 × 8/side", cue: "Press low back lightly into the floor the whole time." },
          { name: "Side plank (knees ok)", dose: "3 × 20–30 s/side", cue: "Straight line hip-to-shoulder, don't sag." },
          { name: "Hip hinge to box / RDL (light)", dose: "3 × 8", cue: "Hinge at hips, flat back, feel hamstrings." },
        ],
        stretches: [
          { name: "Open-book t-spine rotation", dose: "2 × 8/side", cue: "Rotate from the mid-back, follow your hand with your eyes." },
          { name: "Half-kneeling hip-flexor stretch", dose: "3 × 30 s/side", cue: "Tuck the tailbone, squeeze the back glute." },
        ],
        recovery: ["Resume zone-2 cardio (walk/bike)", "Sleep position: side-lying with pillow between knees"],
        progressionCriteria: ["Pain mostly <2/10 with daily tasks", "Can hold side plank 30 s pain-free", "Hinge pattern feels strong, not guarded"],
      },
      {
        key: "return",
        goal: "Re-load the hinge and reintroduce training volume progressively.",
        durationGuide: "Until back to full training, no flare.",
        exercises: [
          { name: "Goblet squat", dose: "3 × 8", cue: "Brace, neutral spine, controlled depth." },
          { name: "Trap-bar / Romanian deadlift (build load)", dose: "3 × 5, add 5–10% weekly", cue: "Stop if pain >3/10 or form breaks." },
          { name: "Suitcase carry", dose: "3 × 30 m/side", cue: "Stay tall and square, resist side-bend." },
        ],
        stretches: [{ name: "Standing hip flexor + t-spine flow", dose: "Daily, 2 min", cue: "Maintain the mobility you rebuilt." }],
        recovery: ["Re-enter your program at ~60% prior loads, build over 2–3 weeks", "Keep one trunk-endurance drill in warm-ups"],
        progressionCriteria: ["Full pain-free range", "Hinging at moderate loads without symptoms next day"],
      },
    ],
  },
  knee: {
    region: "knee",
    title: "Knee Recovery Path",
    commonPatterns: ["Patellofemoral pain (front-of-knee ache)", "Tendon irritation (patellar/quad)", "Mild overuse after volume spikes"],
    avoidWhileAcute: ["Deep loaded squats/lunges into pain", "Plyometrics & jumping", "Downhill running"],
    redFlags: [
      "Knee gave way, locked, or won't fully straighten/bend",
      "Significant swelling within hours of an injury, or inability to bear weight",
    ],
    phases: [
      {
        key: "acute",
        goal: "Reduce irritation and restore pain-free range and quad activation.",
        durationGuide: "Days 1–5.",
        exercises: [
          { name: "Quad set (isometric)", dose: "3 × 10 × 5 s", cue: "Straight leg, press the back of the knee down, squeeze the thigh." },
          { name: "Straight-leg raise", dose: "3 × 10", cue: "Lock the knee first, then lift; no hip rocking." },
          { name: "Heel slides", dose: "2 × 12", cue: "Slide to a comfortable bend, no sharp pain." },
        ],
        stretches: [{ name: "Gentle calf + quad stretch", dose: "3 × 30 s each", cue: "Mild stretch only." }],
        recovery: ["Relative rest from aggravating loading", "Ice 10–15 min if swollen", "Keep walking within comfort"],
        progressionCriteria: ["Can fully straighten and bend without sharp pain", "Quad set feels strong", "Swelling settling"],
      },
      {
        key: "subacute",
        goal: "Build tendon/quad capacity with controlled, pain-monitored loading.",
        durationGuide: "1–3 weeks.",
        exercises: [
          { name: "Spanish squat (band) isometric", dose: "5 × 30–45 s", cue: "Shins vertical, hold mid-range, ≤3/10 pain." },
          { name: "Step-ups (low box)", dose: "3 × 8/side", cue: "Drive through the heel, control the lowering." },
          { name: "Leg press / sit-to-stand (partial range)", dose: "3 × 10", cue: "Work the pain-free range, add depth weekly." },
        ],
        stretches: [{ name: "Foam-roll quads + calves", dose: "1–2 min each", cue: "Slow, avoid the painful tendon directly." }],
        recovery: ["Tendon pain up to 3/10 during work is OK if settled by next morning", "Zone-2 cycling as cross-training"],
        progressionCriteria: ["Pain-free daily stairs", "Single-leg sit-to-stand controlled", "No next-day flare from sessions"],
      },
      {
        key: "return",
        goal: "Restore strength, then speed/impact for return to training.",
        durationGuide: "Until symmetrical strength and tolerance.",
        exercises: [
          { name: "Bulgarian split squat", dose: "3 × 8/side", cue: "Tall torso, knee tracks over mid-foot." },
          { name: "Heavy slow resistance leg press", dose: "4 × 6, 3 s down", cue: "Build load while pain stays ≤3/10." },
          { name: "Pogo hops → progressive jumps", dose: "Reintroduce last", cue: "Add impact only once strength is symmetrical." },
        ],
        stretches: [{ name: "Dynamic leg swings pre-session", dose: "10/side", cue: "Prep, don't over-stretch." }],
        recovery: ["Rebuild running/jumping volume gradually (10%/week)", "Keep one isometric in warm-ups"],
        progressionCriteria: ["Strength within ~10% of the other leg", "Tolerates jumping/running without next-day pain"],
      },
    ],
  },
  shoulder: {
    region: "shoulder",
    title: "Shoulder Recovery Path",
    commonPatterns: ["Rotator-cuff related pain / impingement", "Ache with overhead pressing", "Post-volume irritation"],
    avoidWhileAcute: ["Overhead pressing into pain", "Behind-the-neck movements", "Heavy bench at full range if painful", "Upright rows"],
    redFlags: [
      "Sudden weakness lifting the arm after a trauma (possible cuff tear)",
      "Deformity, or pain with pins-and-needles down the arm",
    ],
    phases: [
      {
        key: "acute",
        goal: "Calm irritation and keep pain-free range with light cuff activation.",
        durationGuide: "Days 1–5.",
        exercises: [
          { name: "Pendulum swings", dose: "2 × 30 s each direction", cue: "Let the arm hang and gently circle, relaxed." },
          { name: "Scapular retraction (band light)", dose: "3 × 10", cue: "Squeeze shoulder blades down/back, no shrug." },
          { name: "Isometric external rotation", dose: "3 × 5 × 5 s", cue: "Elbow at side, press into a wall, ≤3/10 pain." },
        ],
        stretches: [{ name: "Doorway pec stretch (gentle)", dose: "3 × 20 s", cue: "Mild stretch across the chest, not the front of the joint." }],
        recovery: ["Avoid aggravating overhead reaching", "Ice if acutely irritable", "Keep elbow/wrist moving"],
        progressionCriteria: ["Can raise the arm to shoulder height with ≤3/10 pain", "Isometrics pain-free"],
      },
      {
        key: "subacute",
        goal: "Build rotator-cuff and scapular control through range.",
        durationGuide: "2–4 weeks.",
        exercises: [
          { name: "Side-lying external rotation (light DB)", dose: "3 × 12", cue: "Elbow pinned to ribs, slow control." },
          { name: "Prone Y-T-W raises", dose: "3 × 8 each", cue: "Lead with the thumbs, squeeze the mid-back." },
          { name: "Scaption raise (light)", dose: "3 × 10", cue: "Raise in the 'scarecrow' plane, thumbs up, stop at shoulder height." },
        ],
        stretches: [{ name: "Sleeper stretch (gentle)", dose: "2 × 20 s", cue: "Only mild — never force internal rotation." }],
        recovery: ["Add rows and pulling before pressing", "Sleep: avoid lying directly on the shoulder"],
        progressionCriteria: ["Full pain-free overhead reach", "Cuff/scapular drills strong and symmetrical"],
      },
      {
        key: "return",
        goal: "Reintroduce pressing and overhead load progressively.",
        durationGuide: "Until full overhead tolerance.",
        exercises: [
          { name: "Landmine press", dose: "3 × 8", cue: "Press at an angle first — kinder than strict overhead." },
          { name: "Incline DB press (build)", dose: "3 × 8, add load weekly", cue: "Pain ≤3/10, control the eccentric." },
          { name: "Overhead press (reintroduce)", dose: "3 × 6", cue: "Add only once landmine/incline are symptom-free." },
        ],
        stretches: [{ name: "Thoracic extension over foam roller", dose: "1–2 min", cue: "Open the upper back to free the shoulder." }],
        recovery: ["Re-enter pressing at ~60% prior loads", "Keep cuff work in warm-ups long-term"],
        progressionCriteria: ["Pain-free overhead pressing at moderate loads", "No next-day ache"],
      },
    ],
  },
  ankle_foot: {
    region: "ankle_foot",
    title: "Ankle / Foot Recovery Path",
    commonPatterns: ["Lateral ankle sprain (rolled ankle)", "Achilles/calf overuse", "Plantar foot ache"],
    avoidWhileAcute: ["Running & jumping", "Unstable/uneven terrain", "Cutting & change-of-direction"],
    redFlags: [
      "Unable to bear weight / take 4 steps after an injury (possible fracture)",
      "Bony tenderness over the ankle knobs, or rapid significant swelling/bruising",
    ],
    phases: [
      {
        key: "acute",
        goal: "Protect, settle swelling, and restore gentle pain-free motion.",
        durationGuide: "Days 1–5.",
        exercises: [
          { name: "Ankle alphabet", dose: "2 × through A–Z", cue: "Trace letters with the toes, pain-free range." },
          { name: "Ankle pumps", dose: "3 × 20", cue: "Point and flex, keep blood moving." },
          { name: "Isometric eversion/inversion", dose: "3 × 5 × 5 s", cue: "Press against a fixed object, gentle." },
        ],
        stretches: [{ name: "Towel calf stretch (seated)", dose: "3 × 20 s", cue: "Gentle pull, knee straight then bent." }],
        recovery: ["Relative rest + elevate when swollen", "Compression sock for comfort", "Walk within pain-free limits"],
        progressionCriteria: ["Can bear full weight and walk without a limp", "Swelling reducing", "Pain-free ankle circles"],
      },
      {
        key: "subacute",
        goal: "Restore strength, balance (proprioception), and full range.",
        durationGuide: "1–3 weeks.",
        exercises: [
          { name: "Banded ankle eversion/inversion", dose: "3 × 15 each", cue: "Slow, full control through range." },
          { name: "Heel raises (double → single)", dose: "3 × 12", cue: "Full height, control the lowering." },
          { name: "Single-leg balance", dose: "3 × 30 s", cue: "Progress eyes-closed / unstable surface as able." },
        ],
        stretches: [{ name: "Wall calf + soleus stretch", dose: "3 × 30 s each", cue: "Knee straight, then bent for the soleus." }],
        recovery: ["Reintroduce zone-2 cycling/elliptical", "Lace support during longer walks"],
        progressionCriteria: ["Single-leg balance 30 s steady", "Single-leg heel raises pain-free", "Full symmetrical range"],
      },
      {
        key: "return",
        goal: "Rebuild impact tolerance and change-of-direction.",
        durationGuide: "Until full sport/running tolerance.",
        exercises: [
          { name: "Pogo hops (in place)", dose: "3 × 20", cue: "Stiff, springy ankles; reintroduce impact gradually." },
          { name: "Lateral bounds", dose: "3 × 6/side", cue: "Stick the landing, control the ankle." },
          { name: "Progressive run/cut drills", dose: "Build weekly", cue: "Add speed and direction changes last." },
        ],
        stretches: [{ name: "Dynamic ankle mobility pre-session", dose: "1 min", cue: "Prep before impact work." }],
        recovery: ["Rebuild running volume ~10%/week", "Consider a brace for early return to cutting sports"],
        progressionCriteria: ["Hops/bounds confident and pain-free", "Tolerates running & cutting without swelling"],
      },
    ],
  },
  neck: {
    region: "neck",
    title: "Neck Recovery Path",
    commonPatterns: ["Mechanical neck stiffness", "Tension/posture-related ache", "Stiffness after desk/sleep posture"],
    avoidWhileAcute: ["Heavy overhead/axial loading", "Shrugs & upright rows into pain", "End-range neck stretching"],
    redFlags: [
      "Pain/tingling/weakness spreading into the arm or hand",
      "Severe headache, dizziness, visual changes, or pain after trauma — seek urgent care",
    ],
    phases: [
      {
        key: "acute",
        goal: "Reduce guarding and restore gentle, pain-free neck motion.",
        durationGuide: "Days 1–4.",
        exercises: [
          { name: "Chin nods (deep neck flexor)", dose: "3 × 10 × 3 s", cue: "Small 'yes' nod, gentle — don't crane forward." },
          { name: "Scapular setting", dose: "3 × 10", cue: "Gently draw shoulder blades down and back." },
          { name: "Pain-free range rotations", dose: "2 × 8/side", cue: "Turn within comfort only." },
        ],
        stretches: [{ name: "Upper-trap stretch (gentle)", dose: "3 × 20 s/side", cue: "Ease the ear toward the shoulder, no force." }],
        recovery: ["Frequent posture breaks from screens", "Heat to ease muscle guarding", "Supportive pillow at night"],
        progressionCriteria: ["Can look over both shoulders with ≤3/10 pain", "Reduced resting tension", "No arm symptoms"],
      },
      {
        key: "subacute",
        goal: "Build deep-neck and scapular endurance for posture.",
        durationGuide: "1–3 weeks.",
        exercises: [
          { name: "Prone chin tuck holds", dose: "3 × 10 s", cue: "Lift the head slightly while tucking the chin." },
          { name: "Band face pulls", dose: "3 × 12", cue: "Pull to the forehead, squeeze the mid-back." },
          { name: "Wall angels", dose: "3 × 8", cue: "Keep ribs down and arms tracking the wall." },
        ],
        stretches: [{ name: "Levator scapulae + t-spine extension", dose: "2 × 20 s", cue: "Gentle, pair with mid-back mobility." }],
        recovery: ["Set up an ergonomic screen/desk position", "Resume cardio; keep loads off the neck"],
        progressionCriteria: ["Full pain-free range", "Can hold good posture without fatigue ache"],
      },
      {
        key: "return",
        goal: "Reintroduce loaded carries and upper-body training.",
        durationGuide: "Until full training tolerance.",
        exercises: [
          { name: "Farmer carries", dose: "3 × 30 m", cue: "Tall posture, braced, shoulders packed." },
          { name: "Rows (build load)", dose: "3 × 10", cue: "Pull with the back, neck relaxed." },
          { name: "Overhead/axial work (reintroduce)", dose: "Progress last", cue: "Add only once symptom-free at lighter work." },
        ],
        stretches: [{ name: "Daily neck mobility flow", dose: "2 min", cue: "Maintain the range you regained." }],
        recovery: ["Re-enter pressing/loading at reduced loads", "Keep posture drills in warm-ups"],
        progressionCriteria: ["Pain-free training including carries", "No symptom return with daily posture"],
      },
    ],
  },
};

export function getProtocol(region: RegionKey): RehabProtocol {
  return REHAB_PROTOCOLS[region];
}

export function getPhase(region: RegionKey, phase: RehabPhaseKey): RehabPhase {
  return REHAB_PROTOCOLS[region].phases.find((p) => p.key === phase) ?? REHAB_PROTOCOLS[region].phases[0];
}

export function nextPhase(phase: RehabPhaseKey): RehabPhaseKey | null {
  const i = REHAB_PHASE_KEYS.indexOf(phase);
  return i >= 0 && i < REHAB_PHASE_KEYS.length - 1 ? REHAB_PHASE_KEYS[i + 1] : null;
}

export const REGION_LABELS: Record<RegionKey, string> = {
  lower_back: "Lower Back",
  knee: "Knee",
  shoulder: "Shoulder",
  ankle_foot: "Ankle / Foot",
  neck: "Neck",
};
