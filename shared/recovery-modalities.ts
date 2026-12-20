// Task #371 — Static data for the Recovery Hub.
//
// Source-of-truth for all recovery tools, modalities, readiness bands, and
// the deterministic "today's plan" generator that picks 5 sections of work
// from the user's owned tools. Server uses the same module so chat-system
// prompts and plan generation stay aligned with the client UI.

export type ToolCategory = "SMR" | "Mobility" | "Thermal" | "Compression" | "Other";
export interface RecoveryTool {
  id: string;
  cat: ToolCategory;
  label: string;
  /** SVG path data for the inline icon. */
  icon: string;
}
export interface RecoveryModality {
  id: string;
  name: string;
  target: string;
  /** Recommended duration per set (seconds). */
  duration: number;
  sets: string;
  cue: string;
  benefit: string;
  /** Tool id required, or `null` if bodyweight only. */
  tool: string | null;
  /** 1 = easy, 3 = challenging. */
  difficulty: 1 | 2 | 3;
  evidence?: string;
  warning?: string;
}
export type ModalityCategory =
  | "foam_rolling"
  | "stretching"
  | "yoga"
  | "breathwork"
  | "cold_hot"
  | "pt_protocols";

// ── Tool catalog ────────────────────────────────────────────────────────
export const ALL_TOOLS: RecoveryTool[] = [
  // Self-myofascial release
  { id: "foam_roller",   cat: "SMR",         label: "Foam Roller",            icon: "M3 6h18M3 12h18M3 18h18" },
  { id: "lacrosse_ball", cat: "SMR",         label: "Lacrosse Ball",          icon: "M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20z" },
  { id: "massage_gun",   cat: "SMR",         label: "Massage Gun",            icon: "M14 2v4a2 2 0 0 0 2 2h4 M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8L14 2z" },
  { id: "massage_ball",  cat: "SMR",         label: "Massage Ball",           icon: "M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20z M12 8v4l3 3" },
  { id: "roller_stick",  cat: "SMR",         label: "Roller Stick",           icon: "M3 12h18" },
  // Mobility
  { id: "resistance_band", cat: "Mobility",  label: "Resistance Bands",       icon: "M5 12a7 7 0 0 1 14 0" },
  { id: "yoga_mat",       cat: "Mobility",   label: "Yoga Mat",               icon: "M3 6h18v12H3z" },
  { id: "yoga_strap",     cat: "Mobility",   label: "Yoga Strap",             icon: "M5 12h14" },
  { id: "yoga_blocks",    cat: "Mobility",   label: "Yoga Blocks",            icon: "M3 6h18v12H3z" },
  // Contrast / thermal
  { id: "ice_bath",       cat: "Thermal",    label: "Cold Plunge / Ice Bath", icon: "M12 2v4M12 18v4M4.93 4.93l2.83 2.83M16.24 16.24l2.83 2.83M2 12h4M18 12h4" },
  { id: "hot_tub",        cat: "Thermal",    label: "Hot Tub / Sauna",        icon: "M12 2a5 5 0 0 1 5 5v3a5 5 0 0 1-10 0V7a5 5 0 0 1 5-5z" },
  { id: "heating_pad",    cat: "Thermal",    label: "Heating Pad",            icon: "M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78L12 21.23l8.84-8.84a5.5 5.5 0 0 0 0-7.78z" },
  { id: "ice_pack",       cat: "Thermal",    label: "Ice Pack",               icon: "M12 2v4M12 18v4M4.93 4.93l2.83 2.83" },
  // Compression
  { id: "compression",    cat: "Compression",label: "Compression Sleeves",    icon: "M12 2L4 7v10l8 5 8-5V7L12 2z" },
  { id: "normatec",       cat: "Compression",label: "NormaTec / Pneumatic",   icon: "M12 2L4 7v10l8 5 8-5V7L12 2z" },
  // Other
  { id: "pull_up_bar",    cat: "Other",      label: "Pull-Up Bar",            icon: "M3 6h18" },
  { id: "nothing",        cat: "Other",      label: "No Equipment",           icon: "M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zM8 12h8" },
];
export const TOOL_BY_ID: Record<string, RecoveryTool> = Object.fromEntries(
  ALL_TOOLS.map(t => [t.id, t]),
);

// ── Modality library ────────────────────────────────────────────────────
export const MODALITIES: Record<ModalityCategory, RecoveryModality[]> = {
  foam_rolling: [
    { id: "fr_lats", name: "Lat Foam Roll", target: "Lats / thoracic", duration: 60, sets: "2x30 sec each side",
      cue: "Arm overhead, roll from armpit to mid-back. Pause on tender spots 3-5 sec.",
      benefit: "Reduces lat tightness that causes anterior shoulder tilt and limits overhead range.",
      tool: "foam_roller", difficulty: 1 },
    { id: "fr_thoracic", name: "Thoracic Spine Mobilization", target: "Upper back / T-spine", duration: 90, sets: "10 extensions over roller",
      cue: "Place roller perpendicular to spine at mid-back. Arms crossed. Extend backward over roller. Move 2 inches up, repeat.",
      benefit: "Restores thoracic extension lost from bench and overhead pressing. Directly improves posture.",
      tool: "foam_roller", difficulty: 1 },
    { id: "fr_quads", name: "Quad Foam Roll", target: "Rectus femoris / vastus lateralis", duration: 60, sets: "2x30 sec each side",
      cue: "Prone position, roller under mid-thigh. Use forearms to control pressure. Bend knee to 90 deg on tender spots.",
      benefit: "Reduces DOMS from squat/lunge patterns. Restores knee flexion ROM.",
      tool: "foam_roller", difficulty: 1 },
    { id: "fr_it_band", name: "IT Band / TFL Release", target: "IT band / TFL", duration: 60, sets: "2x30 sec each side",
      cue: "Side-lying on roller, lateral thigh from hip to knee. Stack feet or bend bottom knee for support. Go slow.",
      benefit: "Reduces lateral knee pain and hip external rotation limitations common in runners and lifters.",
      tool: "foam_roller", difficulty: 2 },
    { id: "fr_calves", name: "Calf Roll", target: "Gastrocnemius / soleus", duration: 45, sets: "1x45 sec each side",
      cue: "Seated, roller under calf. Cross opposite ankle on top for pressure. Dorsiflex foot for deeper release.",
      benefit: "Addresses ankle dorsiflexion restriction - the #1 cause of poor squat depth.",
      tool: "foam_roller", difficulty: 1 },
    { id: "fr_pecs", name: "Pec Minor Release", target: "Pec minor / anterior shoulder", duration: 60, sets: "2x30 sec each side",
      cue: "Prone, lacrosse ball between chest and floor just inside shoulder. Clock rotations 10x.",
      benefit: "Releases rounded shoulder posture. Directly improves bench press ROM and reduces impingement risk.",
      tool: "lacrosse_ball", difficulty: 2 },
    { id: "fr_glutes", name: "Glute / Piriformis Release", target: "Glutes / piriformis", duration: 60, sets: "2x30 sec each side",
      cue: "Seated on ball, cross one ankle over knee. Lean into the glute. Find tender spot, hold 30 sec.",
      benefit: "Releases hip external rotators. Reduces sciatic nerve tension. Improves hip hinge mechanics.",
      tool: "lacrosse_ball", difficulty: 2 },
  ],
  stretching: [
    { id: "s_hip_flexor", name: "Half-Kneeling Hip Flexor Stretch", target: "Psoas / iliacus / rectus femoris", duration: 60, sets: "3x20 sec each side",
      cue: "Back knee on floor, front foot flat. Posterior pelvic tilt (tuck tailbone). Drive hip forward. Don't lean back - stay tall.",
      benefit: "Addresses the most common tightness in athletes who sit and squat. Directly fixes anterior pelvic tilt.",
      tool: null, difficulty: 1,
      evidence: "Hip flexor tightness > 15 deg increases lumbar extension forces by up to 40% (JOSPT 2019)." },
    { id: "s_90_90", name: "90/90 Hip Rotation Stretch", target: "Hip internal & external rotators", duration: 60, sets: "90 sec each side",
      cue: "Sit with both legs at 90 deg. Lean over front shin with a tall spine. Internally rotate rear hip toward floor.",
      benefit: "Best combined IR/ER stretch for athletes. Addresses the asymmetries that cause knee valgus under load.",
      tool: "yoga_mat", difficulty: 2 },
    { id: "s_world_greatest", name: "World's Greatest Stretch", target: "Full lower body + thoracic", duration: 60, sets: "5 reps each side",
      cue: "Lunge forward, drop elbow to floor inside foot. Rotate elbow to ceiling, eyes follow. Heel down, hip low.",
      benefit: "The single most efficient stretch in existence. Addresses hip, t-spine, hamstring, and ankle simultaneously.",
      tool: null, difficulty: 2 },
    { id: "s_pec_doorway", name: "Doorway Pec Stretch", target: "Pec major / minor / anterior capsule", duration: 45, sets: "3x15 sec, 3 angles",
      cue: "Forearm on doorframe at 3 heights (90, 120, 150 deg). Step through until gentle pull across chest. No shoulder shrug.",
      benefit: "Directly counters anterior chest tightness from pressing. Critical for shoulder health in lifters.",
      tool: null, difficulty: 1 },
    { id: "s_sleeper_stretch", name: "Sleeper Stretch (Posterior Capsule)", target: "Posterior glenohumeral capsule", duration: 45, sets: "3x20 sec each side",
      cue: "Side-lying, shoulder at 90 deg. Use other hand to gently rotate forearm toward the floor. No pain - only tension.",
      benefit: "Gold standard for posterior shoulder tightness. Improves internal rotation lost from bench pressing.",
      tool: "yoga_mat", difficulty: 2,
      evidence: "Reduces GIRD (glenohumeral internal rotation deficit) - a primary predictor of shoulder injury (AJSM 2016)." },
    { id: "s_couch_stretch", name: "Couch Stretch", target: "Rectus femoris / hip flexor complex", duration: 60, sets: "2x60 sec each side",
      cue: "Back knee on floor near wall, shin up the wall. Front foot on floor. Squeeze glute on back leg hard. Stay tall.",
      benefit: "The deepest hip flexor stretch available without equipment. Addresses the root of most anterior knee pain.",
      tool: null, difficulty: 3 },
    { id: "s_hamstring_strap", name: "Supine Hamstring Stretch (Strap)", target: "Hamstrings / posterior chain", duration: 45, sets: "3x30 sec each side",
      cue: "Lie flat, strap around foot, raise leg to first point of tension. Flex foot (not point). Keep opposite leg flat.",
      benefit: "Passive stretch achieves the longest hamstring length. 30 sec is the threshold for lasting length change.",
      tool: "yoga_strap", difficulty: 1 },
    { id: "s_ankle_mob", name: "Ankle Dorsiflexion Mobilization", target: "Talocrural joint / soleus", duration: 45, sets: "2x10 reps each ankle",
      cue: "Foot on box, knee drives over pinky toe without heel rising. Count 1 sec forward, return. Band around ankle helps.",
      benefit: "Every 1 deg of dorsiflexion gained = measurably improved squat depth. Most undertrained mobility.",
      tool: "resistance_band", difficulty: 1 },
  ],
  yoga: [
    { id: "y_childs_pose", name: "Child's Pose (Balasana)", target: "Spine / hips / ankles", duration: 60, sets: "Hold 60-120 sec",
      cue: "Knees wide or together. Forehead to floor. Arms forward or alongside body. Breathe into lower back.",
      benefit: "Decompresses lumbar spine. The most effective passive spinal traction available. Ideal post-deadlift.",
      tool: "yoga_mat", difficulty: 1 },
    { id: "y_pigeon", name: "Pigeon Pose (Eka Pada Rajakapotasana)", target: "Hip external rotators / piriformis", duration: 90, sets: "90 sec each side",
      cue: "Front shin parallel to mat. Square hips. Fold forward. Let hip melt - no forcing. Breathe into resistance.",
      benefit: "The most effective passive stretch for hip external rotators. Reduces sciatic pain, glute tightness.",
      tool: "yoga_mat", difficulty: 3 },
    { id: "y_downdog", name: "Downward Facing Dog", target: "Posterior chain / t-spine / calves", duration: 45, sets: "3x30 sec with pedaling",
      cue: "Hands shoulder-width. Hips high. Alternate heel press to floor. Neck relaxed. Drive floor away with hands.",
      benefit: "Full posterior chain decompression. Simultaneously addresses calf, hamstring, and thoracic stiffness.",
      tool: "yoga_mat", difficulty: 1 },
    { id: "y_lizard", name: "Lizard Pose (Utthan Pristhasana)", target: "Hip flexors / adductors / hip rotators", duration: 60, sets: "60 sec each side",
      cue: "Front foot outside hand. Back knee down or up. Elbow to floor for deeper version. Keep front knee over ankle.",
      benefit: "More complete hip opening than standing lunge. Targets adductors often missed in standard hip flexor work.",
      tool: "yoga_mat", difficulty: 2 },
    { id: "y_thread_needle", name: "Thread the Needle (T-Spine Rotation)", target: "Thoracic spine / posterior shoulder", duration: 45, sets: "10 rotations each side",
      cue: "On hands and knees. Slide one arm under chest, shoulder to floor. Other arm reaches to ceiling. Let gravity work.",
      benefit: "Restores thoracic rotation lost from bilateral pressing. Reduces the #1 cause of shoulder impingement.",
      tool: "yoga_mat", difficulty: 1 },
    { id: "y_supine_twist", name: "Supine Spinal Twist (Supta Matsyendrasana)", target: "Lumbar / thoracic / piriformis", duration: 60, sets: "60 sec each side",
      cue: "On back. Hug one knee to chest, guide across body. Opposite arm out. Look away from knee. Both shoulders flat.",
      benefit: "Gentle lumbar decompression. Restores rotational ROM reduced by heavy bilateral lifting.",
      tool: "yoga_mat", difficulty: 1 },
    { id: "y_legs_wall", name: "Legs Up the Wall (Viparita Karani)", target: "Venous drainage / nervous system", duration: 300, sets: "5 min hold",
      cue: "Hips as close to wall as comfortable. Legs straight up. Arms out. Close eyes. Breathe diaphragmatically.",
      benefit: "Activates parasympathetic nervous system. Reduces lower limb swelling from training. Lowers cortisol.",
      tool: "yoga_mat", difficulty: 1 },
  ],
  breathwork: [
    { id: "b_box", name: "Box Breathing (4-4-4-4)", target: "Parasympathetic activation", duration: 240, sets: "4 min / 16 cycles",
      cue: "Inhale 4 counts. Hold 4. Exhale 4. Hold 4. Navy SEALs use this to lower heart rate in acute stress.",
      benefit: "Activates vagal brake. Measurably reduces cortisol within 5 minutes. Used in PTSD recovery protocols.",
      tool: null, difficulty: 1 },
    { id: "b_physiological_sigh", name: "Physiological Sigh", target: "CO2 balance / anxiety reduction", duration: 30, sets: "1-3 repetitions",
      cue: "Double inhale through nose (short, then longer). One long exhale through mouth. Fastest known stress reducer.",
      benefit: "Immediately deflates alveoli that collapse during stress breathing. Reduces anxiety within 30 seconds (Huberman/Stanford 2022).",
      tool: null, difficulty: 1 },
    { id: "b_478", name: "4-7-8 Breathing", target: "Sleep / recovery quality", duration: 180, sets: "4 cycles before sleep",
      cue: "Inhale 4 sec. Hold 7 sec. Exhale 8 sec through mouth. The extended exhale is the key mechanism.",
      benefit: "Activates parasympathetic NS. Best performed before sleep - accelerates sleep onset by extending exhale phase.",
      tool: null, difficulty: 2 },
  ],
  cold_hot: [
    { id: "ct_cold_plunge", name: "Cold Plunge Protocol", target: "Systemic inflammation / CNS recovery", duration: 180, sets: "3 min at 50-59 F (10-15 C)",
      cue: "Enter slowly. Breathe - don't gasp. Aim for controlled exhale. Exit before shivering becomes uncontrollable.",
      benefit: "Reduces systemic inflammation. Spikes dopamine 250%. Do NOT immediately post-hypertrophy - blunts adaptation.",
      tool: "ice_bath", difficulty: 3,
      warning: "Avoid within 4h of strength training - suppresses mTOR and blunts hypertrophy signaling." },
    { id: "ct_contrast", name: "Contrast Therapy (Hot/Cold)", target: "Lymphatic pump / inflammation", duration: 600, sets: "3 cycles: 3 min hot then 1 min cold",
      cue: "Hot tub/sauna at 100-104 F then cold at <60 F. Always end COLD for vasoconstriction.",
      benefit: "The mechanical pump of hot/cold cycling flushes metabolic waste from muscle tissue. Better than either alone.",
      tool: "ice_bath", difficulty: 2 },
    { id: "ct_ice_pack", name: "Localized Ice Application", target: "Acute inflammation / joint pain", duration: 1200, sets: "20 min on, 20 min off",
      cue: "Wrap in thin cloth - never skin contact. 20 min max per cycle. Elevate limb if possible.",
      benefit: "Reduces acute local inflammation and pain. Use for acute injuries or post-heavy training joint soreness.",
      tool: "ice_pack", difficulty: 1 },
  ],
  pt_protocols: [
    { id: "pt_shoulder_cuff", name: "Rotator Cuff Strengthening Circuit", target: "Infraspinatus / supraspinatus / subscapularis", duration: 480, sets: "3x15 each: ER, IR, scaption",
      cue: "Light band - this is not strength work. External rotation: elbow at 90 deg, rotate forearm away from body. Scaption: 30 deg forward of frontal plane.",
      benefit: "Prevents the most common gym injury. Every 10% deficit in rotator cuff strength = 3x shoulder injury risk.",
      tool: "resistance_band", difficulty: 2 },
    { id: "pt_hip_cars", name: "Hip CARs (Controlled Articular Rotations)", target: "Hip joint capsule / ROM maintenance", duration: 120, sets: "5 slow circles each direction each hip",
      cue: "Standing, stabilize non-working hip. Bring knee to 90 deg. Slowly rotate through maximum range - up, out, back, in. 10 sec per circle.",
      benefit: "FRC protocol. Maintains hip joint health and maximum usable range of motion. Used by every pro sports team.",
      tool: null, difficulty: 2 },
    { id: "pt_thoracic_cars", name: "Thoracic CARs", target: "T-spine segmental mobility", duration: 120, sets: "5 circles each direction",
      cue: "On hands and knees. Isolate thoracic - don't compensate with lumbar. Reach elbow to ceiling, then sweep under body.",
      benefit: "Most targeted T-spine mobilization available. Directly transfers to overhead press and front rack position.",
      tool: null, difficulty: 2 },
    { id: "pt_dead_bug", name: "Dead Bug (Core Activation)", target: "Transverse abdominis / core stability", duration: 180, sets: "3x8 each side",
      cue: "Spine flat on floor - no gap. Opposite arm/leg extend SLOWLY to 1 inch above floor. Return. Do not let lumbar lift.",
      benefit: "Activates deep core stabilizers that protect the spine under load. The #1 PT exercise for back pain prevention.",
      tool: "yoga_mat", difficulty: 2 },
    { id: "pt_glute_bridge", name: "Glute Bridge Activation", target: "Gluteus maximus / hip extension", duration: 120, sets: "3x15 with 2 sec hold",
      cue: "Feet hip-width, push through heels. Squeeze glutes at top - don't hyperextend lumbar. Band above knees for abductor activation.",
      benefit: "Fires posterior chain before lower body training or as recovery activation. Reduces anterior knee pain.",
      tool: "resistance_band", difficulty: 1 },
    { id: "pt_scapular_wall_slide", name: "Scapular Wall Slides", target: "Lower trapezius / serratus anterior", duration: 120, sets: "3x10 slow reps",
      cue: "Back and arms against wall. Slide arms up while maintaining contact. Elbows stay at 90 deg for the first rep until comfortable.",
      benefit: "Trains the muscles responsible for scapular upward rotation - weakest in all pressing-dominant athletes.",
      tool: null, difficulty: 2 },
  ],
};
export const MODALITY_BY_ID: Record<string, RecoveryModality> = Object.fromEntries(
  (Object.values(MODALITIES) as RecoveryModality[][])
    .flat()
    .map(m => [m.id, m]),
);

// ── Readiness bands ─────────────────────────────────────────────────────
export type ReadinessLevel = "high" | "medium" | "low";
export interface ReadinessRec {
  label: string;
  /** Semantic token ("emerald" | "amber" | "crimson") that the client maps
   * to its CSS variable / `C` palette. Server payloads stay framework-free. */
  tone: "emerald" | "amber" | "crimson";
  desc: string;
}
export const READINESS_RECS: Record<ReadinessLevel, ReadinessRec> = {
  high:   { label: "Active Recovery",   tone: "emerald", desc: "Low intensity movement to flush metabolites and maintain mobility." },
  medium: { label: "Targeted Recovery", tone: "amber",   desc: "Address primary soreness and restrict intensity." },
  low:    { label: "Passive Recovery",  tone: "crimson", desc: "Prioritize rest, breathwork, and nervous system restoration." },
};
export function getReadinessLevel(score: number | null | undefined): ReadinessLevel {
  if (score == null) return "medium";
  if (score >= 70) return "high";
  if (score >= 45) return "medium";
  return "low";
}

// ── Today's plan generator ─────────────────────────────────────────────
//
// Deterministic — runs on both client and server so the chat coach and the
// rendered plan stay in sync. Picks 5 sections (SMR / PT activation /
// targeted stretching / yoga cooldown / breathwork) plus a thermal block
// when the athlete owns ice tools. Substitution rules:
//   - SMR section is omitted when the athlete owns no foam roller. The
//     section uses a lacrosse-ball pec release in place of a lat roll when
//     a ball is owned.
//   - PT activation swaps the band glute bridge for a no-equipment scapular
//     wall slide when no resistance band is owned.
//   - Stretching swaps the band ankle mob for a couch stretch when no band.
//   - Thermal section appears only when ice tools are owned.

export interface PlanSection {
  section: string;
  /** Semantic tone used to colour the section header on the client. */
  tone: "sapphire" | "orchid" | "amber" | "emerald";
  exercises: RecoveryModality[];
}

function pick(cat: ModalityCategory, id: string): RecoveryModality | undefined {
  return MODALITIES[cat].find(m => m.id === id);
}
export interface PlanInput {
  toolIds: string[];
  readinessLevel: ReadinessLevel;
  /** True when forced-deload OR luteal severity >= 4. Forces an entirely
   * passive plan (mobility + breathwork + yoga only, no thermal, no SMR
   * heavy compression, no loaded PT activation). */
  passiveOnly: boolean;
  /** "luteal" prefers low-impact stretching; "menstrual" / passive-only
   * skips contrast therapy entirely. */
  cyclePhase?: "menstrual" | "follicular" | "ovulatory" | "ovulation" | "luteal" | null;
}

/** Strict tool filter — only keeps modalities whose `tool` is null
 * (bodyweight) or whose required tool the athlete owns. The "nothing"
 * sentinel collapses to bodyweight-only just like an empty tool list. */
function filterByTools(
  list: (RecoveryModality | undefined)[],
  ownsTool: (toolId: string) => boolean,
): RecoveryModality[] {
  return list
    .filter((e): e is RecoveryModality => !!e)
    .filter(e => e.tool === null || ownsTool(e.tool));
}
export function generateTodaysPlan(input: PlanInput): PlanSection[] {
  const { toolIds, readinessLevel, passiveOnly, cyclePhase } = input;
  // "nothing" sentinel and empty list both mean bodyweight only.
  const bodyweightOnly = toolIds.length === 0 || toolIds.includes("nothing");
  const tools = new Set(bodyweightOnly ? [] : toolIds);
  const ownsTool = (id: string) => tools.has(id);

  const hasFoam = ownsTool("foam_roller");
  const hasBall = ownsTool("lacrosse_ball") || ownsTool("massage_ball");
  const hasBand = ownsTool("resistance_band");
  const hasIce  = ownsTool("ice_bath") || ownsTool("ice_pack");

  const plan: PlanSection[] = [];

  // ── Passive recovery override: low readiness OR forced-deload OR
  // high luteal severity — only mobility, breathwork, and restorative
  // yoga. No SMR (compression), no loaded PT activation, no thermal. ──
  if (passiveOnly || readinessLevel === "low") {
    plan.push({
      section: "PT Activation",
      tone: "orchid",
      exercises: filterByTools(
        [
          pick("pt_protocols", "pt_hip_cars"),
          pick("pt_protocols", "pt_thoracic_cars"),
          ownsTool("yoga_mat") ? pick("pt_protocols", "pt_dead_bug") : undefined,
        ],
        ownsTool,
      ),
    });
    plan.push({
      section: "Targeted Stretching",
      tone: "sapphire",
      exercises: filterByTools(
        [
          pick("stretching", "s_hip_flexor"),
          pick("stretching", "s_pec_doorway"),
          pick("stretching", "s_couch_stretch"),
        ],
        ownsTool,
      ),
    });
    plan.push({
      section: "Yoga Cooldown",
      tone: "orchid",
      exercises: filterByTools(
        [
          pick("yoga", "y_childs_pose"),
          pick("yoga", "y_supine_twist"),
          pick("yoga", "y_legs_wall"),
        ],
        ownsTool,
      ),
    });
    plan.push({
      section: "Breathwork",
      tone: "emerald",
      exercises: filterByTools(
        [
          pick("breathwork", "b_physiological_sigh"),
          pick("breathwork", "b_478"),
          pick("breathwork", "b_box"),
        ],
        ownsTool,
      ),
    });
    return plan.filter(s => s.exercises.length > 0);
  }

  // ── Standard / active recovery composition ──
  // SMR section only when the athlete owns either a foam roller OR a
  // ball — never serve a SMR header with zero exercises.
  if (hasFoam || hasBall) {
    plan.push({
      section: "Soft Tissue Release",
      tone: "sapphire",
      exercises: filterByTools(
        [
          pick("foam_rolling", "fr_quads"),
          pick("foam_rolling", "fr_glutes"),
          hasBall ? pick("foam_rolling", "fr_pecs") : pick("foam_rolling", "fr_lats"),
          pick("foam_rolling", "fr_thoracic"),
          pick("foam_rolling", "fr_calves"),
        ],
        ownsTool,
      ),
    });
  }

  // PT activation always present — `pt_hip_cars` + `pt_thoracic_cars`
  // are bodyweight, and the band/scap-wall slide branch covers users
  // without bands. `pt_dead_bug` only included when a yoga mat is owned
  // (the spec calls for it on a mat; otherwise athlete picks bodyweight
  // alternatives via the Library).
  plan.push({
    section: "PT Activation",
    tone: "orchid",
    exercises: filterByTools(
      [
        pick("pt_protocols", "pt_hip_cars"),
        pick("pt_protocols", "pt_thoracic_cars"),
        ownsTool("yoga_mat") ? pick("pt_protocols", "pt_dead_bug") : undefined,
        hasBand ? pick("pt_protocols", "pt_glute_bridge") : pick("pt_protocols", "pt_scapular_wall_slide"),
      ],
      ownsTool,
    ),
  });

  // Stretching — `s_hip_flexor`, `s_world_greatest`, `s_pec_doorway`,
  // `s_couch_stretch` are bodyweight; mat/band-gated items only added
  // when those tools are present.
  plan.push({
    section: "Targeted Stretching",
    tone: "sapphire",
    exercises: filterByTools(
      [
        pick("stretching", "s_hip_flexor"),
        pick("stretching", "s_world_greatest"),
        ownsTool("yoga_mat") ? pick("stretching", "s_90_90") : pick("stretching", "s_couch_stretch"),
        pick("stretching", "s_pec_doorway"),
        hasBand ? pick("stretching", "s_ankle_mob") : undefined,
      ],
      ownsTool,
    ),
  });

  // Yoga cooldown only with a mat. For luteal phase users, prefer
  // gentler poses by demoting `y_legs_wall` ahead of more demanding work.
  if (ownsTool("yoga_mat")) {
    const yogaList = cyclePhase === "luteal"
      ? [pick("yoga", "y_childs_pose"), pick("yoga", "y_legs_wall"), pick("yoga", "y_supine_twist")]
      : [pick("yoga", "y_childs_pose"), pick("yoga", "y_supine_twist"), pick("yoga", "y_legs_wall")];
    plan.push({
      section: "Yoga Cooldown",
      tone: "orchid",
      exercises: filterByTools(yogaList, ownsTool),
    });
  }

  // Breathwork is always available — all bodyweight.
  plan.push({
    section: "Breathwork",
    tone: "emerald",
    exercises: filterByTools(
      [
        pick("breathwork", "b_physiological_sigh"),
        pick("breathwork", "b_box"),
      ],
      ownsTool,
    ),
  });

  // Thermal — only when ice tools present AND not menstrual / passive.
  if (hasIce && cyclePhase !== "menstrual") {
    const id = ownsTool("ice_bath") ? "ct_cold_plunge" : "ct_ice_pack";
    plan.push({
      section: "Thermal Recovery",
      tone: "amber",
      exercises: filterByTools([pick("cold_hot", id)], ownsTool),
    });
  }

  return plan.filter(s => s.exercises.length > 0);
}

// ── Chat system prompt ─────────────────────────────────────────────────
//
// This prompt mirrors the spec's verbatim Recovery Coach system prompt
// (attached_assets/Pasted-import-useState-useEffect-useRef…txt L484-L505)
// with the addition of training goal + cycle phase context lines, and
// an appended passive-recovery directive when the athlete is in a
// forced-deload window or has a high luteal symptom severity.

export interface CoachAthleteContext {
  readiness: number | null;
  hrvMs: number | null;
  sleepHours: number | null;
  sorenessLocation: string | null;
  sorenessScore: number | null;
  lastSession: string | null;
  toolIds: string[];
  passiveOnly: boolean;
  /** Her training goal as AI surfaces name it (`goalForAI` in
   * shared/training-goals.ts). Was the pathway tag, defaulting to
   * "Hypertrophy"; unknown now reads "not set". */
  trainingGoal?: string | null;
  /** What recovery protects first for that goal (`recoveryPrioritiesForAI`). */
  recoveryPriorities?: string | null;
  /** Resolved cycle phase, or null when the athlete hasn't opted in. */
  cyclePhase?: "menstrual" | "follicular" | "ovulatory" | "ovulation" | "luteal" | null;
}
export function buildCoachSystemPrompt(ctx: CoachAthleteContext): string {
  const toolNames = ctx.toolIds
    .map(id => TOOL_BY_ID[id]?.label || id)
    .filter(Boolean)
    .join(", ");

  const lines = [
    "You are the Recovery Coach on the athlete's Aithōs coaching team: readiness, sleep, soreness, mobility and recovery modalities. You are an AI coach, not a licensed clinician.",
    "",
    "ATHLETE PROFILE:",
    `- Today's readiness score: ${ctx.readiness ?? "unknown"}/100`,
    `- HRV: ${ctx.hrvMs ?? "unknown"} ms`,
    `- Sleep: ${ctx.sleepHours ?? "unknown"}h`,
    `- Primary soreness: ${ctx.sorenessLocation ?? "not reported"} (${ctx.sorenessScore ?? "?"}/10)`,
    `- Last session: ${ctx.lastSession ?? "unknown"}`,
    `- Training goal: ${ctx.trainingGoal ?? "not set"}`,
    ...(ctx.recoveryPriorities ? [`- What recovery protects first for this goal: ${ctx.recoveryPriorities}`] : []),
    `- Available recovery tools: ${toolNames || "bodyweight only"}`,
  ];

  lines.push(
    "",
    "You are evidence-based, direct, and specific. You cite research when relevant. You know:",
    "",
    "- FRC / functional range conditioning",
    "- DNS (Dynamic Neuromuscular Stabilization)",
    "- PRI (Postural Restoration Institute) principles",
    "- Sports physical therapy protocols",
    "- Soft tissue science",
    "- Sleep and HRV optimization",
    "",
    "Never be vague. Always give specific exercises, durations, and coaching cues. If they ask about an injury or pain, always recommend seeing a professional in addition to your guidance.",
  );

  return lines.join("\n");
}
