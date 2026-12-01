/**
 * shared/catalog/exercises.ts
 *
 * Full exercise catalog = the original seeded gym catalog plus the
 * home / travel / conditioning / mobility movements that make
 * equipment-aware programming possible (a kettlebell-only hotel room, a
 * garage with a rack and bands, a park with a pull-up bar).
 *
 * Every row carries:
 *   - `needs`   canonical equipment tokens (shared/equipment.ts) required
 *               to perform it — drives the space scanner, quick workouts
 *               and the swap engine's `required_equipment` column.
 *   - `pattern` movement slot used by the quick-workout generator.
 *
 * Pure data + pure functions: imported by server/seed.ts, the quick-workout
 * generator and the static browser preview.
 */
import type { EquipmentToken } from "../equipment";
import { BASE_EXERCISES, type ExerciseDef } from "./base-exercises";
import { EXERCISE_DESCRIPTIONS } from "./exercise-descriptions";

export type { ExerciseDef, WorkoutDef, WorkoutExerciseDef } from "./base-exercises";

export type MovementPattern =
  | "squat" | "hinge" | "lunge" | "h_push" | "v_push" | "h_pull" | "v_pull"
  | "core" | "carry" | "calves" | "curl" | "triceps" | "delts" | "chest_iso"
  | "leg_iso" | "glute" | "traps" | "conditioning" | "plyo" | "mobility";

export interface CatalogExercise extends ExerciseDef {
  needs: EquipmentToken[];
  pattern: MovementPattern;
  /** 1 = anyone can do it safely, 3 = needs real technique. */
  skill: 1 | 2 | 3;
  description?: string;
  instructions?: string;
}

// ─── New movements ─────────────────────────────────────────────────────
type Row = [
  name: string, muscleGroup: string, equipment: string, needs: EquipmentToken[],
  pattern: MovementPattern, skill: 1 | 2 | 3, description: string, steps: string[],
];

const R: Row[] = [
  // ── Bodyweight ──
  ["Push-Up", "chest", "bodyweight", ["bodyweight"], "h_push", 1,
    "The go-anywhere chest, shoulder and triceps builder. Scales from incline to weighted.",
    ["Hands just outside shoulder-width, body in one straight line from head to heels.", "Lower until your chest is a fist from the floor, elbows about 45° from your sides.", "Press the floor away to full lockout without letting the hips sag.", "Elevate your hands on a bench or counter to make it easier."]],
  ["Incline Push-Up", "chest", "bodyweight", ["bodyweight"], "h_push", 1,
    "A push-up with hands elevated — the on-ramp to full push-ups and a great high-rep finisher.",
    ["Hands on a bench, box or counter, body straight.", "Lower your chest to the edge under control.", "Press back to lockout, squeezing the chest.", "Lower the surface over time to progress."]],
  ["Pike Push-Up", "shoulders", "bodyweight", ["bodyweight"], "v_push", 2,
    "A bodyweight overhead press that loads the shoulders and triceps.",
    ["Start in a push-up, then walk your feet in so your hips point to the ceiling.", "Bend your elbows to lower the top of your head toward the floor between your hands.", "Press back up to straight arms.", "Elevate your feet on a box to make it harder."]],
  ["Diamond Push-Up", "triceps", "bodyweight", ["bodyweight"], "triceps", 2,
    "A close-hand push-up that shifts the work onto the triceps.",
    ["Place hands under your chest with thumbs and index fingers touching.", "Keep elbows tucked as you lower your chest to your hands.", "Press to lockout, squeezing the triceps.", "Drop to your knees if you lose a straight body line."]],
  ["Air Squat", "quads", "bodyweight", ["bodyweight"], "squat", 1,
    "The foundational squat pattern — builds leg endurance and mobility with zero equipment.",
    ["Feet shoulder-width, toes slightly out, arms forward for balance.", "Sit the hips back and down until thighs pass parallel, chest tall.", "Keep knees tracking over the toes.", "Drive through the whole foot to stand."]],
  ["Jump Squat", "quads", "bodyweight", ["bodyweight"], "plyo", 2,
    "Explosive squat jump for power and conditioning.",
    ["Squat to about quarter depth with arms back.", "Explode up, swinging arms overhead, leaving the floor.", "Land softly through the mid-foot with knees tracking over toes.", "Reset briefly between reps to keep each one powerful."]],
  ["Bodyweight Reverse Lunge", "quads", "bodyweight", ["bodyweight"], "lunge", 1,
    "A knee-friendly lunge that trains each leg independently.",
    ["Stand tall, then step one foot back.", "Lower until the back knee nearly touches the floor, front shin near vertical.", "Push through the front foot to return to standing.", "Alternate legs or finish all reps on one side."]],
  ["Walking Lunge", "quads", "bodyweight", ["bodyweight"], "lunge", 1,
    "Continuous lunges that build legs, balance and conditioning at the same time.",
    ["Step forward into a long stride and lower the back knee toward the floor.", "Drive through the front heel to bring the back foot through into the next step.", "Keep the torso upright and core braced.", "Hold dumbbells at your sides to add load."]],
  ["Glute Bridge", "glutes", "bodyweight", ["bodyweight"], "glute", 1,
    "Floor-based hip extension that switches on the glutes and spares the low back.",
    ["Lie on your back, knees bent, feet flat and hip-width.", "Brace your core and drive through your heels to lift the hips.", "Squeeze the glutes hard at the top with ribs down.", "Lower under control and repeat."]],
  ["Single-Leg Glute Bridge", "glutes", "bodyweight", ["bodyweight"], "glute", 1,
    "Unilateral glute bridge — doubles the load without adding weight.",
    ["Set up like a glute bridge, then extend one leg.", "Drive through the planted heel to lift your hips level.", "Pause and squeeze at the top.", "Lower slowly; switch sides after the set."]],
  ["Wall Sit", "quads", "bodyweight", ["bodyweight"], "squat", 1,
    "Isometric quad burner — great for knee-friendly strength endurance.",
    ["Back flat against a wall, slide down until thighs are parallel to the floor.", "Knees over ankles, weight in the heels.", "Hold for time while breathing steadily.", "Stand up by pressing through the feet."]],
  ["Step-Up", "quads", "bodyweight", ["bodyweight"], "lunge", 1,
    "Single-leg strength using a box, bench or sturdy step.",
    ["Place one whole foot on a knee-height box.", "Drive through that foot to stand on the box without pushing off the back leg.", "Lower slowly back down.", "Complete all reps then switch legs."]],
  ["Pistol Squat (Assisted)", "quads", "bodyweight", ["bodyweight"], "squat", 3,
    "A single-leg squat holding a doorframe or post for balance.",
    ["Stand on one leg holding a support at waist height.", "Extend the free leg forward and sit down as deep as you control.", "Use the support only as much as needed.", "Drive up through the planted foot."]],
  ["Inverted Row", "back", "bodyweight", ["rack"], "h_pull", 1,
    "A horizontal bodyweight row under a bar or sturdy table — the push-up's partner.",
    ["Hang under a bar set at hip height, body straight, heels on the floor.", "Pull your chest to the bar, squeezing shoulder blades together.", "Lower to full arm extension.", "Bend the knees to make it easier."]],
  ["Pull-Up", "back", "bodyweight", ["pullup_bar"], "v_pull", 2,
    "The king of upper-body pulling for lats, upper back and biceps.",
    ["Hang from the bar with an overhand grip slightly wider than shoulders.", "Pull your chest toward the bar, driving elbows down.", "Get your chin over the bar without kipping.", "Lower all the way to a dead hang."]],
  ["Negative Pull-Up", "back", "bodyweight", ["pullup_bar"], "v_pull", 1,
    "Slow lowering reps that build the strength for your first pull-ups.",
    ["Jump or step up so your chin is over the bar.", "Lower yourself as slowly as you can — aim for 3-5 seconds.", "Reach a full dead hang at the bottom.", "Reset and repeat."]],
  ["Band-Assisted Pull-Up", "back", "band", ["pullup_bar", "bands"], "v_pull", 1,
    "A pull-up with a loop band under the knee or foot to take off some bodyweight.",
    ["Loop a band over the bar and place a knee or foot in it.", "Pull your chest to the bar with control.", "Lower to a full hang.", "Use a lighter band as you get stronger."]],
  ["Doorframe Row", "back", "bodyweight", ["bodyweight"], "h_pull", 1,
    "A no-equipment row: hold a sturdy doorframe and pull yourself in. Lean back further to make it harder.",
    ["Stand in a doorway and grip both sides of the frame at chest height.", "Walk your feet forward and lean back until your arms are straight, body in a line.", "Pull your chest to the frame, squeezing your shoulder blades together.", "Lower slowly back to straight arms."]],
  ["Prone Y-T-W Raise", "shoulders", "bodyweight", ["bodyweight"], "delts", 1,
    "Face-down arm raises in Y, T and W shapes for rear delts, mid traps and shoulder health.",
    ["Lie face down, forehead resting on a towel, arms overhead in a Y.", "Lift the arms with thumbs up and hold for a beat.", "Lower, move the arms out to a T and repeat, then bend the elbows into a W.", "Keep the neck long and the movement slow."]],
  ["Dead Hang", "back", "bodyweight", ["pullup_bar"], "mobility", 1,
    "Hanging from a bar to build grip strength and decompress the shoulders.",
    ["Grip the bar shoulder-width and let your body hang.", "Keep shoulders slightly engaged, not shrugged into the ears.", "Breathe slowly for the duration.", "Step down carefully."]],
  ["Hanging Knee Raise", "core", "bodyweight", ["pullup_bar"], "core", 1,
    "Lower-ab and hip-flexor work from a hang.",
    ["Hang from a bar, shoulders engaged.", "Curl your knees toward your chest, tilting the pelvis up.", "Lower without swinging.", "Straighten the legs to progress to leg raises."]],
  ["Bench Dip", "triceps", "bodyweight", ["bench"], "triceps", 1,
    "Triceps dip using a bench or chair.",
    ["Hands on the edge of a bench behind you, legs out in front.", "Bend the elbows to lower your hips until upper arms are near parallel.", "Press back to lockout.", "Bend the knees to make it easier."]],
  ["Parallel Bar Dip", "chest", "bodyweight", ["dip_station"], "h_push", 2,
    "Compound push for chest, shoulders and triceps.",
    ["Support yourself on the bars with locked arms.", "Lean slightly forward and lower until shoulders dip just below elbows.", "Press back up to full lockout.", "Use a band or assisted machine if needed."]],
  ["Burpee", "full_body", "bodyweight", ["bodyweight"], "conditioning", 1,
    "Full-body conditioning staple — gets the heart rate up fast.",
    ["From standing, squat and place your hands on the floor.", "Jump or step your feet back into a plank and lower your chest.", "Jump or step your feet back to your hands.", "Stand and jump with hands overhead."]],
  ["Mountain Climber", "core", "bodyweight", ["bodyweight"], "conditioning", 1,
    "Plank-position running that trains core and conditioning.",
    ["Start in a high plank, shoulders over wrists.", "Drive one knee toward your chest, then switch quickly.", "Keep the hips level and core braced.", "Move as fast as you can keep it clean."]],
  ["Jumping Jack", "full_body", "bodyweight", ["bodyweight"], "conditioning", 1,
    "Simple full-body cardio warm-up and finisher.",
    ["Stand tall, feet together, arms at sides.", "Jump the feet wide while swinging the arms overhead.", "Jump back to the start.", "Stay light on the balls of your feet."]],
  ["High Knees", "full_body", "bodyweight", ["bodyweight"], "conditioning", 1,
    "Running in place with knees driven high — fast cardio with no equipment.",
    ["Run in place driving knees to hip height.", "Pump the arms and stay tall.", "Land softly on the balls of your feet.", "Go for time."]],
  ["Skater Jump", "glutes", "bodyweight", ["bodyweight"], "plyo", 2,
    "Lateral bounding that builds single-leg power and hip stability.",
    ["Stand on one leg, slightly bent.", "Leap sideways onto the other leg.", "Land softly and stick the landing for a beat.", "Bound back to the other side."]],
  ["Bear Crawl", "full_body", "bodyweight", ["bodyweight"], "conditioning", 1,
    "Crawling pattern for shoulders, core and coordination.",
    ["On hands and toes, knees hovering an inch off the floor.", "Move opposite hand and foot together.", "Keep the back flat and hips low.", "Crawl forward and back for distance or time."]],
  ["Plank Shoulder Tap", "core", "bodyweight", ["bodyweight"], "core", 1,
    "Anti-rotation core work in a high plank.",
    ["High plank with feet slightly wide.", "Lift one hand to tap the opposite shoulder.", "Keep hips completely still.", "Alternate sides."]],
  ["Side Plank", "core", "bodyweight", ["bodyweight"], "core", 1,
    "Lateral core and obliques — protects the low back.",
    ["Lie on your side, elbow under shoulder, feet stacked.", "Lift your hips into a straight line.", "Hold without letting the hips drop.", "Switch sides."]],
  ["Dead Bug", "core", "bodyweight", ["bodyweight"], "core", 1,
    "Deep core control drill — safe, effective and back-friendly.",
    ["Lie on your back, arms up, knees bent at 90° over hips.", "Press your low back into the floor.", "Extend the opposite arm and leg slowly without arching.", "Return and switch sides."]],
  ["Bird Dog", "core", "bodyweight", ["bodyweight"], "core", 1,
    "Spinal stability drill for the back extensors and glutes.",
    ["On hands and knees, back flat.", "Reach one arm forward and the opposite leg back.", "Pause, keeping hips square.", "Return and switch sides."]],
  ["Hollow Body Hold", "core", "bodyweight", ["bodyweight"], "core", 2,
    "Gymnastics core hold that builds total-body tension.",
    ["Lie on your back, arms overhead.", "Press the low back down and lift shoulders and legs off the floor.", "Hold a shallow banana shape.", "Bend the knees to make it easier."]],
  ["Superman", "back", "bodyweight", ["bodyweight"], "hinge", 1,
    "Prone back extension for the spinal erectors and glutes.",
    ["Lie face down, arms overhead.", "Lift arms, chest and legs a few inches off the floor.", "Pause and squeeze the glutes.", "Lower with control."]],
  ["Reverse Crunch", "core", "bodyweight", ["bodyweight"], "core", 1,
    "Lower-ab crunch that curls the pelvis instead of the neck.",
    ["Lie on your back, knees bent over hips.", "Curl your hips off the floor, bringing knees to chest.", "Lower slowly without swinging.", "Keep the arms flat beside you."]],
  ["Calf Raise", "calves", "bodyweight", ["bodyweight"], "calves", 1,
    "Bodyweight calf raise — do it off a step for full range.",
    ["Stand on the edge of a step, heels hanging.", "Rise as high as possible onto the balls of your feet.", "Pause at the top.", "Lower until you feel a stretch."]],
  ["Lateral Lunge", "glutes", "bodyweight", ["bodyweight"], "lunge", 1,
    "Side lunge for adductors, glutes and frontal-plane strength.",
    ["Stand with feet wide.", "Shift into one hip, bending that knee while the other leg stays straight.", "Sit back as far as is comfortable.", "Push back to center and switch sides."]],

  // ── Dumbbell ──
  ["Goblet Squat", "quads", "dumbbells", ["dumbbells"], "squat", 1,
    "A dumbbell or kettlebell held at the chest — the easiest way to learn a great squat.",
    ["Hold one dumbbell vertically against your chest.", "Sit down between your heels, elbows inside the knees.", "Keep the chest tall and heels down.", "Stand by driving through the whole foot."]],
  ["Dumbbell Romanian Deadlift", "hamstrings", "dumbbells", ["dumbbells"], "hinge", 1,
    "Hip-hinge for hamstrings and glutes with dumbbells.",
    ["Stand holding dumbbells in front of the thighs.", "Soften the knees and push the hips back, sliding the weights down the legs.", "Stop when you feel a strong hamstring stretch, back flat.", "Drive the hips forward to stand."]],
  ["Dumbbell Split Squat", "quads", "dumbbells", ["dumbbells"], "lunge", 1,
    "Static lunge with dumbbells — a big-bang single-leg builder.",
    ["Take a long stance with dumbbells at your sides.", "Lower the back knee toward the floor.", "Keep the front heel planted.", "Drive back up and repeat before switching legs."]],
  ["Dumbbell Reverse Lunge", "quads", "dumbbells", ["dumbbells"], "lunge", 1,
    "Loaded reverse lunge — knee friendly and great for glutes.",
    ["Hold dumbbells at your sides.", "Step back and lower until the back knee nearly touches.", "Drive through the front foot to stand.", "Alternate legs."]],
  ["Dumbbell Step-Up", "quads", "dumbbells", ["dumbbells"], "lunge", 1,
    "Step-up holding dumbbells for single-leg strength — use a box, bench or sturdy stair.",
    ["Hold dumbbells at your sides, one foot on a knee-height box, bench or step.", "Drive through the top foot to stand on the box.", "Lower slowly.", "Switch legs after the set."]],
  ["Dumbbell Floor Press", "chest", "dumbbells", ["dumbbells"], "h_push", 1,
    "Chest press from the floor — no bench needed and shoulder friendly.",
    ["Lie on the floor, knees bent, dumbbells over the chest.", "Lower until the upper arms touch the floor.", "Pause, then press back up.", "Keep elbows about 45° from your sides."]],
  ["Dumbbell Push Press", "shoulders", "dumbbells", ["dumbbells"], "v_push", 2,
    "Overhead press with leg drive — lets you move more weight with power.",
    ["Dumbbells at the shoulders, feet hip-width.", "Dip slightly at the knees.", "Drive through the legs and press the weights overhead.", "Lower under control to the shoulders."]],
  ["Dumbbell Thruster", "full_body", "dumbbells", ["dumbbells"], "conditioning", 2,
    "Front squat into overhead press in one move — a conditioning heavy hitter.",
    ["Hold dumbbells at the shoulders.", "Squat to parallel.", "Drive up and press the weights overhead in one motion.", "Bring them back to the shoulders and flow into the next rep."]],
  ["Renegade Row", "back", "dumbbells", ["dumbbells"], "h_pull", 2,
    "A plank row that trains back and anti-rotation core at the same time.",
    ["High plank holding dumbbells, feet wide.", "Row one dumbbell to your hip without rotating the hips.", "Lower and repeat on the other side.", "Drop to knees to make it easier."]],
  ["Dumbbell Pullover", "back", "dumbbells", ["dumbbells", "bench"], "v_pull", 1,
    "Lat and chest stretch-focused movement.",
    ["Lie across or along a bench holding one dumbbell over the chest.", "Lower it behind your head with slightly bent elbows.", "Feel the lats stretch.", "Pull it back over the chest."]],
  ["Dumbbell Farmer Carry", "full_body", "dumbbells", ["dumbbells"], "carry", 1,
    "Walk with heavy dumbbells — grip, traps, core and conditioning in one.",
    ["Pick up heavy dumbbells and stand tall.", "Walk with short, quick steps.", "Keep the shoulders back and core braced.", "Go for distance or time."]],
  ["Suitcase Carry", "core", "dumbbells", ["dumbbells"], "carry", 1,
    "One-sided carry that hammers the obliques.",
    ["Hold one heavy dumbbell at your side.", "Walk without leaning toward the weight.", "Stay tall through the crown of your head.", "Switch hands halfway."]],
  ["Dumbbell Snatch", "full_body", "dumbbells", ["dumbbells"], "conditioning", 3,
    "Explosive single-arm floor-to-overhead lift for power.",
    ["Dumbbell between the feet, hinge and grip it.", "Drive through the legs and pull the dumbbell up close to the body.", "Punch it overhead to lockout.", "Lower under control and switch arms."]],
  ["Dumbbell Front Raise", "shoulders", "dumbbells", ["dumbbells"], "delts", 1,
    "Front delt isolation.",
    ["Stand with dumbbells in front of the thighs.", "Raise one or both to shoulder height with a soft elbow.", "Pause briefly.", "Lower slowly."]],
  ["Dumbbell Upright Row", "shoulders", "dumbbells", ["dumbbells"], "delts", 1,
    "Side delts and traps with dumbbells.",
    ["Hold dumbbells in front of your thighs.", "Lead with the elbows and pull the weights to lower-chest height.", "Keep the wrists below the elbows.", "Lower slowly."]],
  ["Dumbbell Tricep Kickback", "triceps", "dumbbells", ["dumbbells"], "triceps", 1,
    "Triceps isolation in a hinged position.",
    ["Hinge forward with a flat back, elbows tucked high at your sides.", "Extend the elbow until the arm is straight behind you.", "Squeeze, then lower.", "Keep the upper arm still."]],
  ["Dumbbell Glute Bridge", "glutes", "dumbbells", ["dumbbells"], "glute", 1,
    "Glute bridge with a dumbbell across the hips.",
    ["Lie on your back holding a dumbbell on your hips.", "Drive through the heels to lift the hips.", "Squeeze the glutes at the top.", "Lower slowly."]],
  ["Dumbbell Bent-Over Row", "back", "dumbbells", ["dumbbells"], "h_pull", 1,
    "Two-dumbbell row from a hinge — no bench needed.",
    ["Hinge until your torso is about 45°, dumbbells hanging.", "Row both to your hips, squeezing shoulder blades.", "Lower to a full stretch.", "Keep the back flat throughout."]],
  ["Dumbbell Sumo Squat", "glutes", "dumbbells", ["dumbbells"], "squat", 1,
    "Wide-stance squat holding a dumbbell — glutes and adductors.",
    ["Wide stance, toes out, one dumbbell hanging between the legs.", "Sit straight down keeping the chest up.", "Push the knees out over the toes.", "Stand and squeeze the glutes."]],
  ["Dumbbell Hang Clean", "full_body", "dumbbells", ["dumbbells"], "conditioning", 2,
    "Athletic hip drive that racks dumbbells at the shoulders.",
    ["Hold dumbbells at mid-thigh, slight hinge.", "Extend the hips explosively and shrug.", "Pull under and catch the dumbbells at your shoulders.", "Lower and reset."]],
  ["Zottman Curl", "biceps", "dumbbells", ["dumbbells"], "curl", 1,
    "Curl up palms-up, lower palms-down — biceps and forearms together.",
    ["Curl the dumbbells up with palms facing up.", "At the top, rotate to palms facing down.", "Lower slowly.", "Rotate back at the bottom."]],

  // ── Kettlebell ──
  ["Kettlebell Swing", "hamstrings", "kettlebell", ["kettlebell"], "hinge", 2,
    "Explosive hinge that builds the posterior chain and conditioning.",
    ["Kettlebell a foot in front of you, hinge and grip it.", "Hike it back between the legs.", "Snap the hips forward to float the bell to chest height.", "Let it fall back and hinge into the next rep."]],
  ["Kettlebell Goblet Squat", "quads", "kettlebell", ["kettlebell"], "squat", 1,
    "Goblet squat holding a kettlebell by the horns.",
    ["Hold the bell by the horns at your chest.", "Sit down between your heels.", "Elbows inside the knees at the bottom.", "Drive up through the whole foot."]],
  ["Kettlebell Deadlift", "hamstrings", "kettlebell", ["kettlebell"], "hinge", 1,
    "The hinge pattern from the floor with a kettlebell — the first lift to learn.",
    ["Bell between your feet.", "Hinge back, flat back, grip the handle.", "Stand by driving the hips forward.", "Return it to the floor the same way."]],
  ["Kettlebell Clean", "full_body", "kettlebell", ["kettlebell"], "conditioning", 2,
    "Swing the bell into the rack position — power and conditioning.",
    ["Hike the bell back between the legs.", "Drive the hips and keep the bell close.", "Rotate your hand around the handle to catch it softly at the shoulder.", "Drop it back into the hike."]],
  ["Kettlebell Press", "shoulders", "kettlebell", ["kettlebell"], "v_push", 1,
    "Single-arm overhead press from the rack.",
    ["Bell in the rack position at your shoulder.", "Brace and squeeze the glutes.", "Press straight up to lockout.", "Lower back to the rack."]],
  ["Kettlebell Row", "back", "kettlebell", ["kettlebell"], "h_pull", 1,
    "Single-arm row with a kettlebell.",
    ["Staggered stance, hinge forward, free hand on your thigh.", "Row the bell to your hip.", "Squeeze the shoulder blade back.", "Lower to a full stretch."]],
  ["Kettlebell Snatch", "full_body", "kettlebell", ["kettlebell"], "conditioning", 3,
    "One-move floor-to-overhead kettlebell lift — elite conditioning.",
    ["Hike the bell back.", "Drive the hips and pull the bell high.", "Punch through so it rolls softly onto the back of your forearm overhead.", "Drop it back into the hike."]],
  ["Turkish Get-Up", "full_body", "kettlebell", ["kettlebell"], "core", 3,
    "A slow, full-body stand-up holding a bell overhead — shoulder stability and control.",
    ["Lie down holding the bell straight up in one hand.", "Roll to your elbow, then hand, and bridge the hips up.", "Sweep the leg under into a kneel, then stand — eyes on the bell.", "Reverse every step back to the floor."]],
  ["Kettlebell Halo", "shoulders", "kettlebell", ["kettlebell"], "mobility", 1,
    "Circling the bell around the head for shoulder mobility and core control.",
    ["Hold the bell upside down by the horns at your chest.", "Circle it around your head close to the skin.", "Keep the ribs down.", "Alternate directions."]],
  ["Kettlebell Front Rack Carry", "core", "kettlebell", ["kettlebell"], "carry", 1,
    "Carry with the bell racked at the shoulder — upper back and core.",
    ["Clean the bell into the rack.", "Walk tall without leaning.", "Breathe behind the brace.", "Switch sides."]],
  ["Kettlebell Reverse Lunge", "quads", "kettlebell", ["kettlebell"], "lunge", 1,
    "Reverse lunge holding a bell at the chest or side.",
    ["Hold the bell goblet style.", "Step back and lower the knee.", "Drive up through the front foot.", "Alternate legs."]],
  ["Kettlebell Russian Twist", "core", "kettlebell", ["kettlebell"], "core", 1,
    "Rotational core work with a light bell.",
    ["Sit with knees bent, lean back slightly, holding the bell.", "Rotate the bell side to side.", "Move the ribcage, not just the arms.", "Lift the feet to progress."]],

  // ── Bands ──
  ["Band Row", "back", "band", ["bands"], "h_pull", 1,
    "Seated or standing band row — the hotel-room back builder.",
    ["Anchor a band at chest height or loop it around your feet.", "Row the handles to your ribs.", "Squeeze the shoulder blades together.", "Return slowly."]],
  ["Band Chest Press", "chest", "band", ["bands"], "h_push", 1,
    "Standing press against a band anchored behind you.",
    ["Anchor the band behind you at chest height.", "Step forward into tension, handles at the chest.", "Press forward to straight arms.", "Return under control."]],
  ["Band Overhead Press", "shoulders", "band", ["bands"], "v_push", 1,
    "Overhead press standing on a band.",
    ["Stand on the band, handles at shoulders.", "Press overhead to lockout.", "Keep the ribs down.", "Lower slowly."]],
  ["Band Squat", "quads", "band", ["bands"], "squat", 1,
    "Squat standing on a band with handles at the shoulders.",
    ["Stand on the band, handles at shoulder height.", "Squat to depth.", "Drive up against the tension.", "Squeeze at the top."]],
  ["Band Good Morning", "hamstrings", "band", ["bands"], "hinge", 1,
    "Hinge with the band behind the neck — hamstrings and glutes.",
    ["Stand on the band and loop it behind your neck.", "Push the hips back with soft knees.", "Stop when your back stays flat and hamstrings are stretched.", "Drive hips forward to stand."]],
  ["Band Face Pull", "shoulders", "band", ["bands"], "delts", 1,
    "Rear delt and rotator cuff health with a band.",
    ["Anchor the band at face height.", "Pull toward your forehead, elbows high and wide.", "Rotate the thumbs back at the end.", "Return slowly."]],
  ["Band Bicep Curl", "biceps", "band", ["bands"], "curl", 1,
    "Curls standing on a band.",
    ["Stand on the band, palms forward.", "Curl to the shoulders, elbows pinned.", "Squeeze.", "Lower slowly."]],
  ["Band Tricep Pushdown", "triceps", "band", ["bands"], "triceps", 1,
    "Triceps pushdown with the band over a door or bar.",
    ["Anchor the band high.", "Elbows at your sides, push down to straight arms.", "Squeeze the triceps.", "Return without letting elbows drift."]],
  ["Band Lat Pulldown", "back", "band", ["bands"], "v_pull", 1,
    "Kneeling pulldown with a band anchored overhead.",
    ["Anchor the band high and kneel facing it.", "Pull the handles down to your upper chest.", "Drive the elbows to your back pockets.", "Return slowly."]],
  ["Banded Glute Bridge", "glutes", "band", ["bands"], "glute", 1,
    "Glute bridge with a mini band above the knees.",
    ["Mini band just above the knees, lie on your back.", "Push knees out against the band.", "Bridge up and squeeze the glutes.", "Lower slowly."]],
  ["Pallof Press", "core", "band", ["bands"], "core", 1,
    "Anti-rotation press — one of the best spine-friendly core drills.",
    ["Anchor a band at chest height to your side.", "Hold it at your sternum and step out into tension.", "Press straight out and hold, resisting the twist.", "Return and repeat; switch sides."]],

  // ── Barbell / rack ──
  ["Front Squat", "quads", "barbell", ["barbell", "rack"], "squat", 3,
    "Bar on the front of the shoulders — quad-heavy and upright.",
    ["Bar in the front rack, elbows high.", "Squat down keeping the torso upright.", "Hit depth with elbows up.", "Drive up through the mid-foot."]],
  ["Trap Bar Deadlift", "full_body", "trap_bar", ["trap_bar"], "hinge", 1,
    "The friendliest heavy deadlift — handles at your sides keep the load centered.",
    ["Stand inside the bar, grip the handles.", "Hips down, chest up, flat back.", "Push the floor away to stand.", "Lower with control."]],
  ["Barbell Row", "back", "barbell", ["barbell"], "h_pull", 2,
    "Bent-over barbell row for a thick upper back.",
    ["Hinge to about 45° holding the bar at arm's length.", "Row the bar to your lower ribs.", "Squeeze the shoulder blades.", "Lower to a full stretch."]],
  ["Barbell Hip Thrust", "glutes", "barbell", ["barbell", "bench"], "glute", 1,
    "Heavy hip thrust with the upper back on a bench.",
    ["Upper back on a bench, bar padded across the hips.", "Drive through the heels to full hip extension.", "Chin tucked, ribs down.", "Lower slowly."]],
  ["Landmine Press", "shoulders", "landmine", ["landmine", "barbell"], "v_push", 1,
    "Angled press that is kind to the shoulders.",
    ["Hold the end of a landmine bar at your shoulder.", "Press up and forward to lockout.", "Keep the core tight.", "Lower under control."]],
  ["Landmine Row", "back", "landmine", ["landmine", "barbell"], "h_pull", 1,
    "Row from a landmine with a V-handle or straddle grip.",
    ["Straddle the bar, hinge forward.", "Row the bar to your chest.", "Squeeze the back.", "Lower to a stretch."]],
  ["Power Clean", "full_body", "barbell", ["barbell"], "plyo", 3,
    "Olympic-style pull for explosive power.",
    ["Bar over mid-foot, grip outside the knees.", "Pull smoothly to the thighs, then explode the hips.", "Pull under and catch in the front rack.", "Stand up fully."]],
  ["Barbell Lunge", "quads", "barbell", ["barbell", "rack"], "lunge", 2,
    "Reverse or walking lunge with a back-racked bar.",
    ["Bar on your upper back.", "Step back into a lunge.", "Drive up through the front foot.", "Alternate legs."]],

  // ── Machines / cables ──
  ["Hack Squat", "quads", "machine", ["machine"], "squat", 1,
    "Machine squat that lets you push the quads hard with a supported back.",
    ["Shoulders under the pads, feet mid-platform.", "Lower until the knees are deeply bent.", "Drive up without locking out hard.", "Keep the back on the pad."]],
  ["Smith Machine Squat", "quads", "smith_machine", ["smith_machine"], "squat", 1,
    "Guided-bar squat — stable and easy to load.",
    ["Bar on the upper back, feet slightly forward.", "Unrack and sit down to depth.", "Drive up through the mid-foot.", "Re-rack by twisting the bar."]],
  ["Machine Chest Press", "chest", "machine", ["machine"], "h_push", 1,
    "Stable, easy-to-learn pressing.",
    ["Handles at mid-chest height.", "Press forward to lockout.", "Return slowly to a stretch.", "Keep the shoulder blades on the pad."]],
  ["Machine Shoulder Press", "shoulders", "machine", ["machine"], "v_push", 1,
    "Seated overhead press on a machine.",
    ["Handles at shoulder height.", "Press overhead.", "Lower under control.", "Keep the back against the pad."]],
  ["Seated Leg Curl", "hamstrings", "machine", ["machine"], "leg_iso", 1,
    "Seated hamstring curl — trains them in a lengthened position.",
    ["Pad above the heels, thigh pad snug.", "Curl the heels down and back.", "Squeeze.", "Return slowly."]],
  ["Cable Row", "back", "cable", ["cable_machine"], "h_pull", 1,
    "Standing or half-kneeling single-arm cable row.",
    ["Set the cable at chest height.", "Row the handle to your ribs.", "Rotate slightly for a full squeeze.", "Return to a stretch."]],
  ["Cable Woodchop", "core", "cable", ["cable_machine"], "core", 1,
    "Rotational power for the obliques.",
    ["Set the cable high and stand side-on.", "Pull diagonally across the body to the opposite hip.", "Rotate through the torso, arms long.", "Return slowly."]],
  ["Cable Pull-Through", "glutes", "cable", ["cable_machine"], "hinge", 1,
    "Hinge with a low cable between the legs — great teacher for hip drive.",
    ["Face away from a low pulley holding a rope between your legs.", "Hinge back.", "Snap the hips forward to stand tall.", "Squeeze the glutes."]],
  ["Straight-Arm Pulldown", "back", "cable", ["cable_machine"], "v_pull", 1,
    "Lat isolation with straight arms.",
    ["High cable, slight hinge, arms straight.", "Sweep the bar to your thighs.", "Squeeze the lats.", "Return slowly."]],
  ["Suspension Row", "back", "trx", ["trx"], "h_pull", 1,
    "Bodyweight row on straps — adjust difficulty by foot position.",
    ["Hold the handles and lean back with a straight body.", "Row your chest to the handles.", "Squeeze the shoulder blades.", "Lower to straight arms."]],
  ["Suspension Push-Up", "chest", "trx", ["trx"], "h_push", 2,
    "Unstable push-up on straps.",
    ["Hands in the handles, body straight.", "Lower your chest between the hands.", "Press back up, keeping the straps still.", "Step forward to make it harder."]],

  // ── Conditioning ──
  ["Rower Intervals", "full_body", "cardio", ["rower"], "conditioning", 1,
    "Hard-easy rowing intervals — legs, back and lungs.",
    ["Strap in, legs drive first, then lean back and pull.", "Row hard for the work interval.", "Paddle easy for the rest interval.", "Keep the stroke rate controlled."]],
  ["Air Bike Sprint", "full_body", "cardio", ["bike"], "conditioning", 1,
    "Short all-out bike efforts — maximal conditioning, minimal impact.",
    ["Set the seat so the knee is slightly bent at the bottom.", "Sprint hard with arms and legs for the work interval.", "Spin easy to recover.", "Repeat."]],
  ["Incline Treadmill Walk", "full_body", "cardio", ["treadmill"], "conditioning", 1,
    "Steady incline walking — zone 2 cardio that is easy on the joints.",
    ["Set an incline of 8-12%.", "Walk at a pace where you can still talk.", "Don't hold the rails.", "Hold for the duration."]],
  ["Ski Erg Intervals", "full_body", "cardio", ["ski_erg"], "conditioning", 1,
    "Upper-body-dominant cardio intervals.",
    ["Arms overhead, hinge and pull the handles down.", "Finish with hands by the hips.", "Work hard, then recover easy.", "Repeat."]],
  ["Jump Rope", "calves", "cardio", ["jump_rope"], "conditioning", 1,
    "Classic skipping for footwork and conditioning.",
    ["Hold the handles at hip height.", "Turn the rope with the wrists.", "Small bounces on the balls of the feet.", "Go for time."]],
  ["Battle Rope Waves", "shoulders", "cardio", ["battle_ropes"], "conditioning", 1,
    "Alternating rope waves for shoulders and conditioning.",
    ["Athletic stance, one rope end in each hand.", "Whip the arms up and down alternately.", "Keep waves reaching the anchor.", "Go for time."]],
  ["Sled Push", "quads", "cardio", ["sled"], "conditioning", 1,
    "Heavy sled pushes — leg drive and conditioning with no eccentric soreness.",
    ["Hands on the poles, body at a 45° lean.", "Drive with short powerful steps.", "Keep the back flat.", "Push for distance."]],
  ["Medicine Ball Slam", "full_body", "cardio", ["medicine_ball"], "conditioning", 1,
    "Overhead-to-floor slams for power and stress relief.",
    ["Lift the ball overhead, rising onto your toes.", "Slam it to the floor as hard as you can.", "Squat to pick it up.", "Repeat quickly."]],
  ["Box Jump", "quads", "bodyweight", ["plyo_box"], "plyo", 2,
    "Jump onto a box for explosive leg power.",
    ["Stand a foot from the box.", "Swing the arms and jump up, landing softly with both feet.", "Stand tall on the box.", "Step down — don't jump down."]],
  ["Medicine Ball Chest Pass", "chest", "cardio", ["medicine_ball"], "plyo", 1,
    "Explosive chest pass against a wall.",
    ["Stand a few feet from a solid wall, ball at the chest.", "Explosively push the ball into the wall.", "Catch and reset.", "Repeat."]],

  // ── Mobility ──
  ["World's Greatest Stretch", "full_body", "bodyweight", ["bodyweight"], "mobility", 1,
    "Hip flexor, hamstring and thoracic opener in one flow.",
    ["Step into a deep lunge, hands inside the front foot.", "Drop the inside elbow toward the instep.", "Rotate and reach that arm to the ceiling.", "Switch sides."]],
  ["Cat-Cow", "back", "bodyweight", ["bodyweight"], "mobility", 1,
    "Gentle spinal flexion and extension to warm up the back.",
    ["On hands and knees.", "Inhale, drop the belly and lift the chest.", "Exhale, round the back toward the ceiling.", "Move slowly with the breath."]],
  ["90/90 Hip Switch", "glutes", "bodyweight", ["bodyweight"], "mobility", 1,
    "Hip internal and external rotation drill.",
    ["Sit with both knees bent at 90°, one in front and one to the side.", "Rotate both knees to the other side.", "Stay tall through the spine.", "Move slowly back and forth."]],
  ["Thoracic Open Book", "back", "bodyweight", ["bodyweight"], "mobility", 1,
    "Upper-back rotation for overhead and posture health.",
    ["Lie on your side, knees bent, arms out in front.", "Open the top arm across your body to the other side.", "Follow it with your eyes.", "Return and repeat; switch sides."]],
  ["Couch Stretch", "quads", "bodyweight", ["bodyweight"], "mobility", 1,
    "Deep quad and hip-flexor stretch.",
    ["Back knee against a wall or couch, shin vertical.", "Front foot planted in a lunge.", "Squeeze the back glute and lift the chest.", "Hold and breathe; switch sides."]],
  ["Deep Squat Hold", "quads", "bodyweight", ["bodyweight"], "mobility", 1,
    "Sitting in the bottom of a squat to open the hips and ankles.",
    ["Squat as deep as you can with heels down.", "Use the elbows to push the knees out.", "Hold a support if needed.", "Breathe and relax into it."]],
  ["Hamstring Floss", "hamstrings", "bodyweight", ["bodyweight"], "mobility", 1,
    "Active hamstring mobility.",
    ["Lie on your back, hold behind one thigh.", "Straighten and bend the knee slowly.", "Keep the other leg flat.", "Switch sides."]],
  ["Foam Roll T-Spine", "back", "bodyweight", ["foam_roller"], "mobility", 1,
    "Roll and extend over a foam roller to loosen the upper back.",
    ["Roller under the upper back, hands behind the head.", "Extend back over the roller.", "Roll up a few inches and repeat.", "Avoid the low back."]],
  ["Band Pass-Through", "shoulders", "band", ["bands"], "mobility", 1,
    "Shoulder mobility with a band or dowel.",
    ["Hold a band wide in front of you.", "Raise it overhead and behind you with straight arms.", "Bring it back to the front.", "Narrow the grip over time."]],
  ["Ankle Rocks", "calves", "bodyweight", ["bodyweight"], "mobility", 1,
    "Knee-to-wall ankle dorsiflexion drill.",
    ["Half kneel facing a wall, front toes a few inches away.", "Drive the knee forward over the toes keeping the heel down.", "Pause and return.", "Switch sides."]],
];

// Short alternatives so the swap dialog has sensible fallbacks.
const EXTRA_ALTERNATIVES: Record<string, string[]> = {
  "Push-Up": ["Incline Push-Up", "Dumbbell Floor Press", "Band Chest Press"],
  "Air Squat": ["Goblet Squat", "Band Squat", "Wall Sit"],
  "Pull-Up": ["Band-Assisted Pull-Up", "Negative Pull-Up", "Lat Pulldown"],
  "Inverted Row": ["Suspension Row", "Band Row", "Doorframe Row"],
  "Doorframe Row": ["Inverted Row", "Band Row", "Suspension Row"],
  "Goblet Squat": ["Kettlebell Goblet Squat", "Air Squat", "Back Squat"],
  "Kettlebell Swing": ["Dumbbell Romanian Deadlift", "Cable Pull-Through", "Glute Bridge"],
  "Trap Bar Deadlift": ["Deadlift", "Dumbbell Romanian Deadlift", "Kettlebell Deadlift"],
  "Front Squat": ["Goblet Squat", "Back Squat", "Hack Squat"],
  "Hack Squat": ["Leg Press", "Back Squat", "Goblet Squat"],
};

export const EXTRA_EXERCISES: CatalogExercise[] = R.map(([name, muscleGroup, equipment, needs, pattern, skill, description, steps]) => ({
  name, muscleGroup, equipment, needs, pattern, skill, description,
  instructions: steps.map((s, i) => `${i + 1}. ${s}`).join("\n"),
  alternatives: EXTRA_ALTERNATIVES[name],
}));

// ─── Derivation for the original catalog ──────────────────────────────
const NEEDS_OVERRIDES: Record<string, EquipmentToken[]> = {
  "EZ Bar Curl": ["ez_bar"],
  "Hip Thrust": ["barbell", "bench"],
  "Barbell 45 Degree Hyperextension": ["machine"],
  "Glute Ham Raise": ["machine"],
  "Nordic Ham Curl": ["bodyweight"],
  "Leg Press": ["leg_press"],
  "Assisted Dip": ["machine"],
  "Assisted Chin-Up": ["machine"],
  "Weighted Dip": ["dip_station"],
  "Tricep Dip": ["dip_station"],
  "Weighted Pull-Up": ["pullup_bar"],
  "Chin-Up": ["pullup_bar"],
  "Eccentric-Accentuated Pull-Up": ["pullup_bar"],
  "Neutral Grip Pull-Up": ["pullup_bar"],
  "Hanging Leg Raise": ["pullup_bar"],
  "Barbell Floor Press": ["barbell"],
  "Floor Skull Crusher": ["barbell"],
  "Sumo Box Squat": ["barbell", "rack", "plyo_box"],
  "Block Pull": ["barbell", "rack"],
  "Chest-Supported T-Bar Row": ["machine"],
  "Bulgarian Split Squat": ["dumbbells", "bench"],
  "Single Leg Dumbbell Hip Thrust": ["dumbbells", "bench"],
  "Band Pull-Apart": ["bands"],
  "Band Lateral Walk": ["bands"],
  "Pull-Through": ["cable_machine"],
  "Deficit Push-Up": ["bodyweight"],
  "Neck Flexion/Extension": ["bodyweight"],
  "Single-Arm Row": ["dumbbells", "bench"],
  "Bent Over Reverse Dumbbell Flye": ["dumbbells"],
  "Dumbbell Leg Curl": ["dumbbells", "bench"],
};

export function needsFor(ex: { name: string; equipment: string }): EquipmentToken[] {
  if (NEEDS_OVERRIDES[ex.name]) return NEEDS_OVERRIDES[ex.name];
  const n = ex.name.toLowerCase();
  const eq = ex.equipment.toLowerCase();
  if (eq === "barbell") {
    const out: EquipmentToken[] = ["barbell"];
    if (/squat|overhead press|military|good morning|lunge/.test(n)) out.push("rack");
    if (/bench|incline .*press|decline .*press/.test(n)) out.push("rack", "bench");
    if (/skull/.test(n)) out.push("bench");
    return out;
  }
  if (eq === "dumbbells" || eq === "dumbbell") {
    const out: EquipmentToken[] = ["dumbbells"];
    if (/bench|incline|decline|seated|chest-supported|fly|flye|skull|spider|concentration|pullover|lying/.test(n)) out.push("bench");
    return out;
  }
  if (eq === "cable") return ["cable_machine"];
  if (eq === "machine") return /smith/.test(n) ? ["smith_machine"] : ["machine"];
  if (eq === "band") return ["bands"];
  if (eq === "bodyweight") {
    if (/pull-?up|chin-?up|hanging/.test(n)) return ["pullup_bar"];
    if (/dip/.test(n)) return ["dip_station"];
    return ["bodyweight"];
  }
  return ["bodyweight"];
}

export function patternFor(ex: { name: string; muscleGroup: string }): MovementPattern {
  const n = ex.name.toLowerCase();
  const mg = ex.muscleGroup.toLowerCase();
  if (/calf/.test(n)) return "calves";
  if (/shrug/.test(n)) return "traps";
  if (/leg extension|leg curl|ham curl|nordic|glute ham/.test(n)) return "leg_iso";
  if (/hip thrust|bridge|kickback|abduction|lateral walk/.test(n)) return "glute";
  if (/split squat|lunge|step-?up/.test(n)) return "lunge";
  if (/squat|leg press/.test(n)) return "squat";
  if (/deadlift|romanian|good morning|hyperextension|pull-through|block pull/.test(n)) return "hinge";
  if (/curl/.test(n)) return "curl";
  if (/skull|pressdown|tricep|close-grip|dip/.test(n)) return mg === "chest" ? "h_push" : "triceps";
  if (/lateral raise|face pull|reverse pec|reverse .*fl|upright row|pull-apart|rear/.test(n)) return "delts";
  if (/pec deck|flye|fly\b|cable fly/.test(n)) return "chest_iso";
  if (/overhead press|military|shoulder press|arnold/.test(n)) return "v_push";
  if (/pull-?up|chin-?up|pulldown|pullover/.test(n)) return "v_pull";
  if (/row/.test(n)) return "h_pull";
  if (/press|push-?up/.test(n)) return "h_push";
  if (mg === "core" || /crunch|plank|leg raise|sit-up/.test(n)) return "core";
  if (mg === "traps") return "traps";
  return "core";
}

function skillFor(ex: ExerciseDef): 1 | 2 | 3 {
  const n = ex.name.toLowerCase();
  if (/pause|deficit|snatch-grip|low-bar|block pull|eccentric|weighted|behind-the-neck|nordic|glute ham/.test(n)) return 3;
  if (ex.equipment === "barbell" || /pull-?up|chin-?up|dip/.test(n)) return 2;
  return 1;
}

export const BASE_CATALOG: CatalogExercise[] = BASE_EXERCISES.map(ex => ({
  ...ex,
  needs: needsFor(ex),
  pattern: patternFor(ex),
  skill: skillFor(ex),
  description: EXERCISE_DESCRIPTIONS[ex.name]?.description,
  instructions: EXERCISE_DESCRIPTIONS[ex.name]?.instructions,
}));

/** Every exercise the database is seeded with, in seed order. */
export const EXERCISE_CATALOG: CatalogExercise[] = [...BASE_CATALOG, ...EXTRA_EXERCISES];

export const CATALOG_BY_NAME: Map<string, CatalogExercise> = new Map(
  EXERCISE_CATALOG.map(e => [e.name.toLowerCase(), e]),
);
