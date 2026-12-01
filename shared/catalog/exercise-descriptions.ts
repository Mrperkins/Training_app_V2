/**
 * shared/catalog/exercise-descriptions.ts
 *
 * Static catalog of exercises with metadata (muscle groups, equipment, cues). Read by the seed script and at runtime for swap recommendations.
 */

export const EXERCISE_DESCRIPTIONS: Record<string, { description: string; instructions: string }> = {
  "Back Squat": {
    description: "A foundational compound lift targeting the quads, glutes, and core. The king of lower body exercises for building overall leg strength and mass.",
    instructions: "1. Set up the barbell on a squat rack at upper chest height.\n2. Step under the bar and position it across your upper traps (high bar) with feet shoulder-width apart.\n3. Unrack the bar and take 2-3 steps back, toes slightly pointed out.\n4. Brace your core, then descend by pushing your hips back and bending your knees until thighs are at least parallel to the floor.\n5. Drive through your full foot to stand back up, keeping your chest tall and back tight.\n6. Re-brace at the top before the next rep."
  },
  "Barbell Bench Press": {
    description: "The ultimate upper body pushing exercise, primarily targeting the chest, front delts, and triceps. A staple for building a strong, powerful chest.",
    instructions: "1. Lie flat on the bench with your eyes under the bar and feet flat on the floor.\n2. Grip the bar slightly wider than shoulder-width, retract your shoulder blades, and arch your upper back.\n3. Unrack the bar and hold it directly over your chest with arms locked out.\n4. Lower the bar in a controlled manner to your mid-chest, keeping elbows at roughly 45 degrees.\n5. Press the bar back up explosively to full lockout, driving through your chest and triceps.\n6. Keep your glutes on the bench and maintain your arch throughout the set."
  },
  "Deadlift": {
    description: "The ultimate full-body strength builder, hitting your entire posterior chain including the back, glutes, and hamstrings. No exercise builds raw total-body power quite like the deadlift.",
    instructions: "1. Stand with feet hip-width apart, the barbell over your mid-foot.\n2. Hinge at the hips and grip the bar just outside your knees with a double overhand or mixed grip.\n3. Drop your hips, lift your chest, and pull the slack out of the bar by engaging your lats.\n4. Drive through the floor by pushing your feet down, keeping the bar close to your body.\n5. Lock out at the top by squeezing your glutes and standing tall with shoulders back.\n6. Lower the bar back to the floor under control by hinging at the hips first, then bending your knees."
  },
  "Overhead Press": {
    description: "A strict standing barbell press that builds serious shoulder strength and size while engaging the core for stability. The gold standard for overhead pressing power.",
    instructions: "1. Set the barbell in a rack at collarbone height and grip it just outside shoulder-width.\n2. Unrack the bar and step back, holding it at the front of your shoulders with elbows slightly in front of the bar.\n3. Brace your core and squeeze your glutes to create a stable base.\n4. Press the bar straight up, moving your head slightly back to clear your chin.\n5. Lock the bar out overhead with your biceps by your ears and head pushed forward through the window.\n6. Lower the bar back to your shoulders under control and reset before the next rep."
  },
  "Close-Grip Bench Press": {
    description: "A bench press variation with a narrower grip that shifts emphasis onto the triceps and inner chest. One of the best compound movements for building tricep mass and lockout strength.",
    instructions: "1. Lie on the bench and grip the bar with hands about shoulder-width apart or slightly narrower.\n2. Retract your shoulder blades and plant your feet firmly on the floor.\n3. Unrack the bar and hold it over your lower chest with arms locked.\n4. Lower the bar to your lower chest, keeping your elbows tucked close to your sides.\n5. Press the bar back up to lockout, focusing on squeezing through your triceps.\n6. Maintain tight elbows throughout the movement to keep tension on the triceps."
  },
  "Barbell Curl": {
    description: "A classic bicep builder using a straight barbell for maximum loading. Targets both heads of the biceps for overall arm thickness and peak.",
    instructions: "1. Stand tall and grip a barbell with an underhand grip at shoulder width.\n2. Let the bar hang at arm's length with your elbows pinned to your sides.\n3. Curl the bar upward by flexing your biceps, keeping your upper arms stationary.\n4. Squeeze hard at the top when the bar reaches shoulder height.\n5. Lower the bar back down under control, fully extending your arms at the bottom.\n6. Avoid swinging your body or using momentum to lift the weight."
  },
  "EZ Bar Curl": {
    description: "A bicep curl using an angled EZ bar that reduces wrist strain while effectively targeting the biceps. A joint-friendly alternative to the straight barbell curl.",
    instructions: "1. Grip the EZ bar on the angled portions with an underhand grip, hands about shoulder-width apart.\n2. Stand tall with elbows pinned at your sides and the bar at arm's length.\n3. Curl the bar up by contracting your biceps, keeping your upper arms still.\n4. Squeeze at the top of the movement for a brief pause.\n5. Lower the bar slowly back to the starting position with full arm extension.\n6. Keep your torso upright and avoid rocking or swinging to cheat the weight up."
  },
  "Dumbbell Incline Press": {
    description: "An incline pressing movement with dumbbells that emphasizes the upper chest and front delts. Excellent for building a full, well-rounded chest from top to bottom.",
    instructions: "1. Set an adjustable bench to a 30-45 degree incline.\n2. Sit back on the bench with a dumbbell in each hand, resting them on your thighs.\n3. Kick the dumbbells up to shoulder height and press them overhead to the starting position.\n4. Lower the dumbbells to the sides of your upper chest with elbows at about 45 degrees.\n5. Press the dumbbells back up and slightly together, squeezing your chest at the top.\n6. Keep your shoulder blades retracted and feet flat on the floor throughout."
  },
  "Dumbbell Lateral Raise": {
    description: "An isolation exercise that targets the lateral (side) head of the deltoids for wider-looking shoulders. The go-to move for building that capped shoulder look.",
    instructions: "1. Stand with a dumbbell in each hand at your sides, palms facing inward.\n2. Keep a slight bend in your elbows throughout the movement.\n3. Raise both arms out to the sides until they reach shoulder height, leading with your elbows.\n4. Briefly pause at the top with your arms parallel to the floor.\n5. Lower the dumbbells back down slowly under control.\n6. Avoid shrugging your traps or swinging the weights; keep the movement strict and controlled."
  },
  "Bulgarian Split Squat": {
    description: "A single-leg squat variation with the rear foot elevated, crushing the quads and glutes while improving balance. One of the most effective unilateral leg exercises available.",
    instructions: "1. Stand about two feet in front of a bench, holding dumbbells at your sides.\n2. Place the top of one foot on the bench behind you.\n3. Lower your body by bending your front knee until your rear knee nearly touches the floor.\n4. Keep your front shin relatively vertical and your torso upright.\n5. Drive through your front foot to return to the standing position.\n6. Complete all reps on one side before switching legs."
  },
  "Hip Thrust": {
    description: "The premier glute-building exercise that maximally activates the gluteus maximus through hip extension. Nothing builds a strong, powerful set of glutes quite like the hip thrust.",
    instructions: "1. Sit on the floor with your upper back resting against a bench and a loaded barbell over your hips.\n2. Use a pad on the bar for comfort and plant your feet flat on the floor about hip-width apart.\n3. Drive through your heels and squeeze your glutes to lift your hips until your body forms a straight line from shoulders to knees.\n4. Hold the top position for a brief squeeze, keeping your chin slightly tucked.\n5. Lower your hips back down under control without fully resting on the floor.\n6. Keep your core braced and avoid hyperextending your lower back at the top."
  },
  "Leg Extension": {
    description: "A machine isolation exercise that directly targets the quadriceps. Perfect for pre-exhausting or finishing your quads with focused, controlled reps.",
    instructions: "1. Sit in the leg extension machine and adjust the back pad so your knees are aligned with the machine's pivot point.\n2. Hook your ankles behind the lower pad and grip the handles at your sides.\n3. Extend your legs upward by contracting your quads until your legs are fully straight.\n4. Squeeze your quads hard at the top for a one-second hold.\n5. Lower the weight back down slowly under control, stopping just short of the stack touching.\n6. Keep your back flat against the pad and avoid jerking the weight up."
  },
  "Leg Curl": {
    description: "A machine isolation exercise that targets the hamstrings through knee flexion. Essential for balanced leg development and knee joint health.",
    instructions: "1. Lie face down on the leg curl machine with the pad resting just above your heels.\n2. Adjust the machine so your knees are aligned with the pivot point.\n3. Grip the handles and curl your heels toward your glutes by contracting your hamstrings.\n4. Squeeze at the top of the movement for a brief pause.\n5. Lower the weight back down under control without letting the stack rest.\n6. Keep your hips pressed into the pad throughout to avoid lifting your pelvis."
  },
  "Weighted Pull-Up": {
    description: "A pull-up performed with additional weight via a belt or vest, targeting the lats, biceps, and upper back. The ultimate test of relative upper body pulling strength.",
    instructions: "1. Attach a weight plate to a dip belt or hold a dumbbell between your feet.\n2. Hang from a pull-up bar with an overhand grip slightly wider than shoulder-width.\n3. Retract your shoulder blades and engage your lats at the bottom.\n4. Pull yourself up until your chin clears the bar, driving your elbows down and back.\n5. Lower yourself under control to a full dead hang at the bottom.\n6. Avoid kipping or swinging; keep the movement strict for maximum lat engagement."
  },
  "Weighted Dip": {
    description: "A dip performed with added weight to overload the chest, triceps, and front delts. One of the best compound pushing exercises for upper body mass.",
    instructions: "1. Attach additional weight using a dip belt, weighted vest, or dumbbell between your feet.\n2. Mount the dip bars and support yourself with arms fully locked out.\n3. Lean your torso slightly forward to emphasize the chest.\n4. Lower your body by bending your elbows until your upper arms are at least parallel to the floor.\n5. Press back up to full lockout by driving through your palms.\n6. Keep your shoulders down and away from your ears throughout the movement."
  },
  "Chin-Up": {
    description: "An underhand-grip pull-up that heavily recruits the biceps along with the lats and upper back. A fantastic exercise for building both back width and arm size simultaneously.",
    instructions: "1. Grab the pull-up bar with a supinated (underhand) grip, hands about shoulder-width apart.\n2. Hang at full arm extension with your shoulder blades relaxed.\n3. Pull yourself up by driving your elbows down, focusing on squeezing your biceps and lats.\n4. Continue pulling until your chin clears the bar.\n5. Lower yourself slowly back to the dead hang position.\n6. Keep your core tight and avoid excessive swinging or kipping."
  },
  "Face Pull": {
    description: "A cable exercise targeting the rear delts, rhomboids, and external rotators of the shoulder. Essential for shoulder health, posture, and balanced upper back development.",
    instructions: "1. Set a cable machine with a rope attachment at upper chest to face height.\n2. Grab both ends of the rope with an overhand grip and step back to create tension.\n3. Pull the rope toward your face by driving your elbows high and wide.\n4. Separate the rope ends as you pull, rotating your hands so your knuckles face the ceiling at the finish.\n5. Squeeze your rear delts and hold briefly at the fully contracted position.\n6. Return the rope forward slowly under control and repeat."
  },
  "Triceps Pressdown": {
    description: "A cable isolation exercise that targets all three heads of the triceps. A staple arm exercise for building horseshoe-shaped triceps.",
    instructions: "1. Attach a straight bar or V-bar to a high cable pulley.\n2. Stand facing the machine, grip the bar with an overhand grip, and tuck your elbows to your sides.\n3. Press the bar downward by extending your elbows until your arms are fully straight.\n4. Squeeze your triceps hard at the bottom of the movement.\n5. Allow the bar to return upward under control until your forearms are roughly parallel to the floor.\n6. Keep your upper arms stationary throughout; only your forearms should move."
  },
  "Hanging Leg Raise": {
    description: "An advanced core exercise performed hanging from a bar, targeting the lower abs and hip flexors. One of the most effective movements for building a strong, defined midsection.",
    instructions: "1. Hang from a pull-up bar with an overhand grip, arms fully extended.\n2. Keep your legs straight or slightly bent at the knees.\n3. Raise your legs by flexing at the hips until they are parallel to the floor or higher.\n4. Pause briefly at the top, focusing on contracting your lower abs.\n5. Lower your legs back down slowly under control.\n6. Avoid swinging or using momentum; keep the movement strict and deliberate."
  },
  "Bicycle Crunch": {
    description: "A dynamic core exercise that targets the rectus abdominis and obliques through a pedaling motion. Excellent for building rotational core strength and ab definition.",
    instructions: "1. Lie flat on your back with your hands lightly behind your head and legs lifted off the ground.\n2. Bring one knee toward your chest while simultaneously rotating your opposite elbow toward that knee.\n3. Extend the other leg straight out, hovering it above the floor.\n4. Alternate sides in a smooth pedaling motion, rotating your torso with each rep.\n5. Keep your lower back pressed into the floor throughout the movement.\n6. Move at a controlled pace; avoid pulling on your neck with your hands."
  },
  "V Sit-Up": {
    description: "A challenging core exercise where both your upper and lower body rise simultaneously, targeting the entire rectus abdominis. Great for building explosive core strength.",
    instructions: "1. Lie flat on your back with arms extended overhead and legs straight on the floor.\n2. Simultaneously raise your legs and torso off the ground, reaching your hands toward your toes.\n3. Your body should form a V shape at the top of the movement.\n4. Squeeze your abs hard at the peak contraction.\n5. Lower your arms and legs back down slowly without letting them touch the floor.\n6. Maintain control throughout and avoid jerking your body upward."
  },
  "Pendlay Row": {
    description: "A strict barbell row where the bar returns to the floor between each rep, building explosive back thickness and lat strength. Named after coach Glenn Pendlay for its emphasis on power.",
    instructions: "1. Stand over the barbell with feet hip-width apart, the bar over your mid-foot.\n2. Hinge at the hips until your torso is roughly parallel to the floor and grip the bar just outside your knees.\n3. With a flat back, explosively row the bar to your lower chest.\n4. Lower the bar back to the floor under control, letting it come to a complete stop.\n5. Reset your back position before pulling the next rep.\n6. Keep your core braced and avoid excessive body English."
  },
  "Chest-Supported Dumbbell Row": {
    description: "A rowing variation performed lying face down on an incline bench, isolating the mid-back and lats. Eliminates momentum for strict, focused back work.",
    instructions: "1. Set an incline bench to about 30-45 degrees and lie face down with your chest against the pad.\n2. Hold a dumbbell in each hand with arms hanging straight down.\n3. Row both dumbbells up by driving your elbows back and squeezing your shoulder blades together.\n4. Hold the top position briefly for a strong contraction.\n5. Lower the dumbbells back to full arm extension under control.\n6. Keep your chest on the pad at all times to prevent momentum."
  },
  "Chest-Supported T-Bar Row": {
    description: "A chest-supported machine row that targets the mid-back, lats, and rhomboids with minimal lower back stress. Allows you to load heavy without cheating.",
    instructions: "1. Set up on the chest-supported T-bar row machine with your chest flat against the pad.\n2. Grip the handles with your preferred grip width, arms extended.\n3. Row the weight up by driving your elbows back and squeezing your shoulder blades together.\n4. Pause at the top for maximum contraction in your mid-back.\n5. Lower the weight slowly back to full extension.\n6. Keep your chest firmly against the pad throughout the entire set."
  },
  "Barbell Skull Crusher": {
    description: "A lying triceps extension performed with a barbell, targeting the long head of the triceps. One of the most effective exercises for adding mass to the back of your arms.",
    instructions: "1. Lie on a flat bench holding a barbell (or EZ bar) with a narrow overhand grip, arms extended over your chest.\n2. Keep your upper arms vertical and stationary throughout the movement.\n3. Bend your elbows to lower the bar toward your forehead or just behind the top of your head.\n4. Stop when your forearms are just past parallel to the floor.\n5. Extend your elbows to press the bar back up to the starting position.\n6. Keep the movement controlled and avoid flaring your elbows outward."
  },
  "Pec Flye": {
    description: "A machine chest isolation exercise that stretches and contracts the pecs through a wide arc of motion. Perfect for building chest definition and targeting the inner chest fibers.",
    instructions: "1. Sit in the pec flye machine and adjust the seat so the handles are at chest height.\n2. Grip the handles with your elbows slightly bent and press your back against the pad.\n3. Bring the handles together in front of your chest by squeezing your pecs.\n4. Pause briefly at the center and squeeze your chest hard.\n5. Slowly open your arms back to the starting position, feeling a deep stretch in your pecs.\n6. Maintain the slight bend in your elbows throughout and avoid going too far back at the stretch."
  },
  "Standing Calf Raise": {
    description: "A machine exercise that targets the gastrocnemius (upper calf) through plantar flexion while standing. The primary exercise for building thick, powerful calves.",
    instructions: "1. Position yourself in the standing calf raise machine with the pads on your shoulders.\n2. Place the balls of your feet on the edge of the platform, heels hanging off.\n3. Stand tall and let your heels drop below the platform for a full stretch.\n4. Rise up onto your toes as high as possible by contracting your calves.\n5. Hold the top position for a one-second squeeze.\n6. Lower back down slowly under control for a full stretch before the next rep."
  },
  "Seated Calf Raise": {
    description: "A seated calf raise that emphasizes the soleus muscle beneath the gastrocnemius. Essential for complete calf development and lower leg thickness.",
    instructions: "1. Sit in the seated calf raise machine with the pads resting on your lower thighs.\n2. Place the balls of your feet on the platform with heels hanging off the edge.\n3. Release the safety lever and lower your heels for a full stretch.\n4. Push up through the balls of your feet, rising as high as possible.\n5. Squeeze your calves at the top for a one-second hold.\n6. Lower back down slowly, getting a full stretch at the bottom of each rep."
  },
  "Romanian Deadlift": {
    description: "A hip-hinge movement that targets the hamstrings and glutes through an eccentric stretch under load. One of the best exercises for building hamstring length and posterior chain strength.",
    instructions: "1. Stand holding a barbell at hip height with an overhand grip, feet hip-width apart.\n2. Push your hips back while maintaining a slight bend in your knees.\n3. Lower the bar along your thighs and shins, keeping it close to your body.\n4. Descend until you feel a strong stretch in your hamstrings, typically around mid-shin level.\n5. Drive your hips forward to return to standing, squeezing your glutes at the top.\n6. Keep your back flat and chest up throughout the entire range of motion."
  },
  "Dumbbell Shrug": {
    description: "An isolation exercise targeting the upper trapezius muscles for building a thick, powerful neck and yoke. Simple but highly effective for trap development.",
    instructions: "1. Stand holding a dumbbell in each hand at your sides with palms facing your body.\n2. Let your arms hang fully extended with shoulders relaxed.\n3. Shrug your shoulders straight up toward your ears as high as possible.\n4. Squeeze and hold the top position for a one-second contraction.\n5. Lower your shoulders back down slowly under control.\n6. Avoid rolling your shoulders or bending your elbows during the movement."
  },
  "Band Pull-Apart": {
    description: "A resistance band exercise targeting the rear delts, rhomboids, and rotator cuff muscles. A must-do warm-up and prehab movement for healthy shoulders.",
    instructions: "1. Hold a resistance band in front of you at shoulder height with arms extended and hands about shoulder-width apart.\n2. Keep a slight bend in your elbows throughout the movement.\n3. Pull the band apart by squeezing your shoulder blades together and driving your hands outward.\n4. Continue until the band touches your chest and your arms are fully spread.\n5. Slowly return to the starting position under control.\n6. Focus on initiating the pull with your rear delts and upper back, not your arms."
  },
  "Good Morning": {
    description: "A barbell hip-hinge exercise that loads the hamstrings, glutes, and lower back. An excellent posterior chain builder and squat accessory movement.",
    instructions: "1. Position a barbell across your upper back as you would for a squat.\n2. Stand with feet shoulder-width apart and a slight bend in your knees.\n3. Hinge at the hips by pushing them back, lowering your torso toward the floor.\n4. Descend until your torso is roughly parallel to the floor or you feel a deep hamstring stretch.\n5. Reverse the movement by driving your hips forward and squeezing your glutes to stand tall.\n6. Keep your back flat, core braced, and the bar secure throughout the movement."
  },
  "Hammer Curl": {
    description: "A dumbbell curl with a neutral (palms facing each other) grip that targets the brachialis and brachioradialis along with the biceps. Builds thick, impressive arms from every angle.",
    instructions: "1. Stand holding a dumbbell in each hand at your sides with palms facing your body (neutral grip).\n2. Keep your elbows pinned to your sides throughout the movement.\n3. Curl both dumbbells upward simultaneously while maintaining the neutral grip.\n4. Squeeze at the top when the dumbbells reach shoulder height.\n5. Lower the dumbbells back down slowly under control.\n6. Keep your torso upright and avoid swinging the weights."
  },
  "Incline Dumbbell Curl": {
    description: "A bicep curl performed on an incline bench that places the long head of the biceps under a greater stretch. Outstanding for building bicep peak and overall arm shape.",
    instructions: "1. Set an adjustable bench to about 45-60 degrees and sit back with a dumbbell in each hand.\n2. Let your arms hang straight down with palms facing forward.\n3. Curl both dumbbells up by flexing your biceps, keeping your upper arms stationary.\n4. Squeeze hard at the top of the curl.\n5. Lower the dumbbells slowly, fully extending your arms at the bottom for a deep stretch.\n6. Avoid lifting your shoulders off the bench or swinging the weights."
  },
  "Concentration Bicep Curl": {
    description: "A seated single-arm curl with your elbow braced against your inner thigh for strict isolation. One of the best exercises for targeting the bicep peak.",
    instructions: "1. Sit on a bench with your legs spread and hold a dumbbell in one hand.\n2. Brace the back of your working arm's elbow against your inner thigh.\n3. Start with your arm fully extended toward the floor.\n4. Curl the dumbbell up toward your shoulder by contracting your bicep.\n5. Squeeze at the top and hold for a brief moment.\n6. Lower the dumbbell slowly under control and repeat before switching arms."
  },
  "Block Pull": {
    description: "A deadlift performed from an elevated starting position (blocks or mats), targeting the upper back, traps, and lockout strength. Great for overloading the top portion of the deadlift.",
    instructions: "1. Set up blocks or mats so the barbell rests at about mid-shin to knee height.\n2. Stand with feet hip-width apart and the bar over your mid-foot.\n3. Hinge at the hips and grip the bar just outside your knees.\n4. Brace your core, flatten your back, and pull the slack out of the bar.\n5. Drive through the floor and stand up, locking out by squeezing your glutes and upper back.\n6. Lower the bar back to the blocks under control and reset before the next rep."
  },
  "Barbell Floor Press": {
    description: "A bench press variation performed lying on the floor, limiting range of motion to build lockout strength and tricep power. A top-tier accessory for improving your bench press.",
    instructions: "1. Lie on the floor inside a power rack with the barbell set at an appropriate height.\n2. Grip the bar at your normal bench press width and unrack it with arms extended.\n3. Lower the bar under control until your upper arms rest on the floor.\n4. Pause briefly with your triceps on the ground, keeping tension in your muscles.\n5. Press the bar back up explosively to full lockout.\n6. Keep your feet flat on the floor and your shoulder blades squeezed together."
  },
  "Deficit Push-Up": {
    description: "A push-up performed with hands elevated on blocks or handles, increasing the range of motion to deeply stretch the chest. A bodyweight exercise that rivals dumbbell pressing for chest development.",
    instructions: "1. Place two blocks, push-up handles, or weight plates on the floor about shoulder-width apart.\n2. Set up in a push-up position with your hands on the elevated surfaces.\n3. Keep your body in a straight line from head to heels with your core braced.\n4. Lower your chest below the level of your hands, getting a deep stretch in your pecs.\n5. Press back up to full arm extension, squeezing your chest at the top.\n6. Maintain a controlled tempo and avoid letting your hips sag."
  },
  "Helms Row": {
    description: "A chest-supported dumbbell row performed on a low incline bench, allowing for a greater range of motion and strict form. Named after Dr. Eric Helms for its effectiveness at isolating the lats.",
    instructions: "1. Set an adjustable bench to a low incline (around 30 degrees) and lie face down.\n2. Hold a dumbbell in each hand with arms hanging straight down.\n3. Row the dumbbells up by driving your elbows toward the ceiling.\n4. Squeeze your shoulder blades together at the top of each rep.\n5. Lower the dumbbells slowly under full control to a dead hang.\n6. Keep your chest against the bench at all times to prevent cheating."
  },
  "Single-Arm Lat Pulldown": {
    description: "A unilateral cable pulldown that targets each lat independently for balanced back development. Excellent for fixing muscle imbalances and building a mind-muscle connection with each side.",
    instructions: "1. Attach a single handle to a high cable pulley and sit at the lat pulldown station.\n2. Grab the handle with one hand and extend your arm fully overhead.\n3. Pull the handle down toward your shoulder by driving your elbow down and back.\n4. Squeeze your lat at the bottom of the movement.\n5. Slowly extend your arm back to the starting position under control.\n6. Complete all reps on one side before switching to the other arm."
  },
  "Single-Arm Row": {
    description: "A unilateral dumbbell row performed with one hand on a bench for support, targeting the lats and mid-back. Allows you to focus on each side independently and use heavy weight safely.",
    instructions: "1. Place one knee and the same-side hand on a flat bench for support.\n2. Hold a dumbbell in the opposite hand with your arm fully extended toward the floor.\n3. Keep your back flat and parallel to the floor.\n4. Row the dumbbell up toward your hip by driving your elbow back.\n5. Squeeze your lat and mid-back at the top, then lower the weight slowly.\n6. Complete all reps on one side before switching."
  },
  "Nordic Ham Curl": {
    description: "A bodyweight hamstring exercise that involves a controlled eccentric lowering of your body. One of the most intense hamstring strengtheners and injury-prevention exercises available.",
    instructions: "1. Kneel on a pad with your feet anchored under a sturdy support or held by a partner.\n2. Keep your body straight from your knees to your head.\n3. Slowly lower your body toward the floor by extending at the knees, resisting gravity with your hamstrings.\n4. Lower as far as you can under control before catching yourself with your hands.\n5. Push off the floor lightly and use your hamstrings to pull yourself back to the upright position.\n6. Keep your hips extended throughout; avoid bending at the waist."
  },
  "Glute Ham Raise": {
    description: "A posterior chain exercise performed on a GHD machine, targeting the hamstrings, glutes, and lower back. An exceptional exercise for building hamstring strength at both the knee and hip.",
    instructions: "1. Set up on the glute-ham raise machine with your feet against the footplate and knees just behind the pad.\n2. Start at the top position with your torso upright and perpendicular to the floor.\n3. Lower your body forward in a controlled manner by straightening your knees.\n4. Descend until your body is roughly parallel to the floor.\n5. Contract your hamstrings and glutes to curl your body back up to the starting position.\n6. Keep your back flat and core braced throughout the movement."
  },
  "Snatch-Grip Romanian Deadlift": {
    description: "A Romanian deadlift performed with a wide snatch-width grip, increasing the range of motion and upper back demand. Exceptional for building the entire posterior chain and improving grip strength.",
    instructions: "1. Grip the barbell with a wide snatch grip (hands near the collars) and stand with feet hip-width apart.\n2. Retract your shoulder blades and lock your lats to stabilize the wide grip.\n3. Push your hips back while keeping a slight knee bend, lowering the bar along your thighs.\n4. Descend until you feel a deep stretch in your hamstrings.\n5. Drive your hips forward to stand back up, squeezing your glutes at the top.\n6. Keep the bar close to your body and your back flat throughout the entire lift."
  },
  "Hip Abduction": {
    description: "A machine exercise that targets the gluteus medius and minimus by moving the legs outward against resistance. Key for hip stability, glute shaping, and injury prevention.",
    instructions: "1. Sit in the hip abduction machine with your back against the pad and feet on the footrests.\n2. Position the leg pads against your outer thighs or knees.\n3. Press your legs apart against the resistance as far as you can.\n4. Squeeze your outer glutes at the fully open position.\n5. Slowly bring your legs back together under control.\n6. Keep your back flat against the pad and avoid using momentum."
  },
  "Band Lateral Walk": {
    description: "A resistance band exercise performed in a lateral walking pattern to fire up the glute medius and hip stabilizers. A perfect warm-up or activation drill before leg training.",
    instructions: "1. Place a resistance band around your legs just above your knees or around your ankles.\n2. Stand in a quarter squat position with feet hip-width apart and tension on the band.\n3. Step laterally to one side, leading with the outside foot.\n4. Follow with the trailing foot, maintaining tension on the band at all times.\n5. Take 10-15 steps in one direction, then reverse direction.\n6. Stay low in the squat position throughout and push your knees out against the band."
  },
  "Pull-Through": {
    description: "A cable hip-hinge exercise targeting the glutes and hamstrings. An excellent movement for learning the hip hinge pattern and building posterior chain endurance.",
    instructions: "1. Attach a rope handle to a low cable pulley and straddle it, facing away from the machine.\n2. Reach between your legs and grip the rope with both hands.\n3. Walk forward a step or two to create tension on the cable.\n4. Hinge at your hips by pushing them back while keeping a slight bend in your knees.\n5. Drive your hips forward explosively, squeezing your glutes hard at the top.\n6. Let the cable pull your hands back between your legs as you hinge back for the next rep."
  },
  "Barbell 45 Degree Hyperextension": {
    description: "A loaded hyperextension performed on a 45-degree back extension bench with a barbell, targeting the glutes, hamstrings, and spinal erectors. A powerful posterior chain builder.",
    instructions: "1. Position yourself in a 45-degree hyperextension bench with your hips at the top of the pad.\n2. Hold a barbell across your upper back, behind your neck.\n3. Lower your torso toward the floor by hinging at the hips.\n4. Descend until you feel a stretch in your hamstrings and glutes.\n5. Drive your torso back up by squeezing your glutes and extending your hips.\n6. Avoid hyperextending your lower back at the top; stop when your body is in a straight line."
  },
  "Lean-Away Lateral Raise": {
    description: "A lateral raise variation performed while leaning away from a support, increasing the range of motion and stretch on the side delts. Superior for building wider, rounder shoulders.",
    instructions: "1. Stand next to a sturdy upright or cable machine and grab it with your inside hand for support.\n2. Hold a dumbbell in your outside hand at your side.\n3. Lean your body away from the support so you are at a slight angle.\n4. Raise the dumbbell out to the side until your arm is parallel to the floor.\n5. Pause at the top and squeeze your lateral delt.\n6. Lower the dumbbell slowly under control, keeping the lean throughout the set."
  },
  "Upright Row": {
    description: "A barbell or cable exercise pulling the weight vertically along the body, targeting the lateral delts and upper traps. Effective for building shoulder width and trap thickness.",
    instructions: "1. Stand and grip a barbell with an overhand grip, hands slightly narrower than shoulder-width.\n2. Let the bar hang at arm's length in front of your thighs.\n3. Pull the bar straight up along your body by leading with your elbows.\n4. Raise the bar until your elbows are at or slightly above shoulder height.\n5. Pause briefly at the top and squeeze your delts and traps.\n6. Lower the bar back down slowly under control to the starting position."
  },
  "Standing Arnold Dumbbell Press": {
    description: "A shoulder press variation starting with palms facing you and rotating to a standard press, hitting all three delt heads. Made famous by Arnold Schwarzenegger for complete shoulder development.",
    instructions: "1. Stand holding two dumbbells at shoulder height with palms facing your body.\n2. Begin pressing the dumbbells overhead while simultaneously rotating your palms to face forward.\n3. Complete the press to full lockout overhead with palms facing away from you.\n4. Reverse the motion by lowering the dumbbells while rotating your palms back toward your body.\n5. Return to the starting position with palms facing you at shoulder height.\n6. Keep your core braced and avoid leaning back excessively."
  },
  "Incline Shrug": {
    description: "A shrug performed lying face down on an incline bench, targeting the mid and lower traps for improved posture and upper back thickness.",
    instructions: "1. Set an incline bench to about 30-45 degrees and lie face down with a dumbbell in each hand.\n2. Let your arms hang straight down toward the floor.\n3. Shrug your shoulders up and back by squeezing your mid and lower traps.\n4. Hold the top position for a one-second contraction.\n5. Lower your shoulders slowly back to the starting position.\n6. Keep your chest on the pad and avoid using momentum."
  },
  "Neck Flexion/Extension": {
    description: "A neck strengthening exercise involving controlled flexion and extension of the cervical spine. Important for neck health, injury prevention, and building a thicker neck.",
    instructions: "1. Sit on a bench or chair with good posture and your back straight.\n2. For flexion: place a weight plate or your hands on your forehead and tuck your chin toward your chest against resistance.\n3. For extension: place a weight plate or your hands on the back of your head and extend your neck back against resistance.\n4. Perform each direction for the prescribed reps with a slow, controlled tempo.\n5. Use light weight and high reps to avoid injury to the cervical spine.\n6. Never jerk or use momentum; keep all movements smooth and controlled."
  },
  "Pause Barbell Bench Press": {
    description: "A bench press with a deliberate pause at the chest, eliminating the stretch reflex to build raw pressing strength. A competition-style movement that exposes and corrects sticking points.",
    instructions: "1. Set up on the bench with your standard bench press form and grip width.\n2. Unrack the bar and lower it to your mid-chest in a controlled manner.\n3. Pause the bar on your chest for 2-3 seconds with full tension in your muscles.\n4. Press the bar explosively back to lockout after the pause.\n5. Keep your shoulder blades retracted and your arch maintained during the pause.\n6. Avoid relaxing or sinking the bar into your chest; stay tight throughout."
  },
  "Pause Deadlift": {
    description: "A deadlift with a controlled pause just below the knee, building positional strength and control in the hardest part of the pull. Excellent for correcting technique flaws.",
    instructions: "1. Set up for a conventional deadlift with your standard stance and grip.\n2. Pull the bar off the floor and pause for 2-3 seconds when the bar reaches just below your knees.\n3. Maintain a flat back and tight lats during the pause.\n4. After the pause, drive your hips forward to complete the lockout.\n5. Lower the bar back to the floor under control.\n6. Focus on keeping your chest up and the bar close to your body throughout."
  },
  "Pause High-Bar Squat": {
    description: "A high-bar squat with a pause at the bottom position, eliminating the bounce and building strength out of the hole. Develops control, stability, and quad strength in the deepest range.",
    instructions: "1. Set up with the barbell positioned high on your traps in a standard high-bar squat position.\n2. Unrack the bar and take your normal squat stance.\n3. Descend into the bottom of the squat until your hip crease is below your knees.\n4. Pause for 2-3 seconds at the bottom while maintaining tension and an upright torso.\n5. Drive out of the hole explosively through your full foot.\n6. Stand tall and rebrace before the next rep."
  },
  "Flat-Back Barbell Bench Press": {
    description: "A bench press performed with a flat back (no arch), increasing the range of motion and emphasizing chest activation. A hypertrophy-focused bench variation for maximum pec stretch.",
    instructions: "1. Lie flat on the bench with your back completely flat against the pad, no arch.\n2. Grip the bar at your normal bench press width and unrack it.\n3. Lower the bar to your chest with a controlled tempo, keeping your back flat.\n4. Touch your chest and press the bar back up to lockout.\n5. Focus on feeling a deep stretch in your pecs at the bottom of each rep.\n6. Keep your feet flat on the floor and maintain the flat back position throughout."
  },
  "Floor Skull Crusher": {
    description: "A skull crusher performed lying on the floor, using the ground as a natural range-of-motion limiter to protect the elbows. A safer variation that still hammers the triceps.",
    instructions: "1. Lie on the floor holding a barbell or EZ bar with a narrow grip, arms extended over your chest.\n2. Keep your upper arms vertical and perpendicular to the floor.\n3. Bend your elbows to lower the bar toward your forehead.\n4. Continue until your triceps lightly touch the floor.\n5. Extend your elbows to press the bar back up, squeezing your triceps at the top.\n6. Keep your elbows from flaring out and maintain a controlled tempo."
  },
  "Low-Bar Back Squat": {
    description: "A squat variation with the bar positioned lower across the rear delts, allowing you to lift heavier loads by leveraging more hip drive. The preferred squat style for powerlifting.",
    instructions: "1. Set the barbell lower across your rear delts and rear shoulder shelf, below the traps.\n2. Use a slightly wider grip and squeeze the bar tight against your back.\n3. Unrack and take 2-3 steps back, adopting a slightly wider stance than a high-bar squat.\n4. Hinge your hips back and sit down until your hip crease passes your knee.\n5. Drive out of the hole by leading with your hips, keeping your chest up.\n6. Lock out at the top by squeezing your glutes and standing tall."
  },
  "Sumo Box Squat": {
    description: "A wide-stance squat performed to a box or bench, targeting the hips, glutes, and inner thighs. Great for building hip strength and teaching proper squat mechanics.",
    instructions: "1. Set up a box or bench behind you at a height that allows your thighs to reach parallel when seated.\n2. Position the bar on your back and take a wide, sumo-style stance with toes pointed out.\n3. Push your hips back and sit down onto the box under control.\n4. Pause briefly on the box while keeping your core braced and muscles engaged.\n5. Drive up off the box by pushing through your heels and driving your hips forward.\n6. Keep your knees tracking over your toes and your chest up throughout."
  },
  "Eccentric-Accentuated Pull-Up": {
    description: "A pull-up variation emphasizing a slow lowering phase to build lat and grip strength through eccentric overload. One of the best ways to build pull-up strength and upper back size.",
    instructions: "1. Grip the pull-up bar with an overhand grip slightly wider than shoulder-width.\n2. Pull yourself up quickly until your chin clears the bar.\n3. At the top, begin lowering yourself as slowly as possible, aiming for 3-5 seconds on the way down.\n4. Control the descent by fighting gravity with your lats and biceps.\n5. Reach a full dead hang at the bottom with arms fully extended.\n6. Immediately pull back up and repeat, maintaining the slow eccentric on every rep."
  },
  "Neutral Grip Pull-Up": {
    description: "A pull-up using parallel handles with palms facing each other, providing a joint-friendly grip that targets the lats and brachialis. Easier on the shoulders and wrists than standard pull-ups.",
    instructions: "1. Grip parallel handles on a pull-up station with palms facing each other (neutral grip).\n2. Hang with arms fully extended and shoulder blades relaxed.\n3. Pull yourself up by driving your elbows down toward your hips.\n4. Continue until your chin is above the handles.\n5. Lower yourself slowly back to a full dead hang.\n6. Keep your core tight and avoid swinging or kipping."
  },
  "Lat Pullover": {
    description: "A cable or machine exercise that isolates the lats through shoulder extension without bicep involvement. Excellent for building a wide back and improving the mind-muscle connection with your lats.",
    instructions: "1. Set up at a cable station with a straight bar or rope attachment at a high pulley.\n2. Stand facing the machine and grip the bar with straight arms at shoulder height.\n3. Keep a slight bend in your elbows and pull the bar down in an arc toward your thighs.\n4. Squeeze your lats hard at the bottom of the movement.\n5. Slowly return the bar back to the starting position under control.\n6. Keep your arms nearly straight throughout and focus on using your lats, not your arms."
  },
  "Dumbbell Seated Shoulder Press": {
    description: "A seated overhead press with dumbbells that targets all three heads of the deltoids. Provides excellent shoulder development with the stability advantage of a seated position.",
    instructions: "1. Sit on a bench with back support, holding a dumbbell in each hand at shoulder height with palms facing forward.\n2. Brace your core and press both dumbbells overhead simultaneously.\n3. Extend your arms fully at the top without locking your elbows aggressively.\n4. Lower the dumbbells back to shoulder height under control.\n5. Keep your back flat against the pad throughout the movement.\n6. Avoid arching your lower back excessively; keep your core engaged."
  },
  "Pec Deck": {
    description: "A machine chest isolation exercise that targets the pectorals through a controlled hugging motion. Great for pre-exhaustion or as a finisher to fully fatigue the chest.",
    instructions: "1. Sit in the pec deck machine and adjust the seat so the handles are at chest height.\n2. Place your forearms against the pads or grip the handles with elbows slightly bent.\n3. Bring the pads or handles together in front of your chest by squeezing your pecs.\n4. Pause and squeeze your chest at the center for a brief contraction.\n5. Slowly open your arms back to the starting position, feeling the stretch.\n6. Keep your back flat against the pad and use a controlled tempo."
  },
  "Reverse Pec Deck": {
    description: "The reverse motion of the pec deck machine, targeting the rear deltoids and upper back. A must-have exercise for shoulder balance and posterior deltoid development.",
    instructions: "1. Sit facing the pec deck machine (facing the pad) and adjust the handles to the rear position.\n2. Grip the handles with arms extended in front of you at chest height.\n3. Pull the handles apart by squeezing your rear delts and upper back.\n4. Continue until your arms are out to your sides and shoulder blades are fully retracted.\n5. Pause briefly and squeeze your rear delts.\n6. Return the handles forward slowly under control."
  },
  "Cable Lateral Raise": {
    description: "A lateral raise performed with a low cable, providing constant tension throughout the range of motion. Superior to dumbbells for maintaining tension at the top and bottom of the lift.",
    instructions: "1. Stand sideways to a low cable pulley and grab the handle with the hand furthest from the machine.\n2. Let your arm hang in front of your body with a slight bend in the elbow.\n3. Raise your arm out to the side until it reaches shoulder height.\n4. Pause at the top and squeeze your lateral delt.\n5. Lower the handle slowly back to the starting position.\n6. Complete all reps on one side before switching to the other."
  },
  "Dumbbell Row": {
    description: "A unilateral rowing movement using a dumbbell that targets the lats, rhomboids, and mid-back. A fundamental back exercise that allows heavy loading with one arm at a time.",
    instructions: "1. Place one knee and hand on a flat bench for support with the other foot on the floor.\n2. Hold a dumbbell in your free hand, arm fully extended toward the floor.\n3. Row the dumbbell up toward your hip by driving your elbow straight back.\n4. Squeeze your lat and mid-back at the top of the movement.\n5. Lower the dumbbell back down slowly with a full stretch.\n6. Keep your back flat and avoid rotating your torso during the row."
  },
  "Dumbbell Walking Lunge": {
    description: "A dynamic lunge performed while walking forward with dumbbells, targeting the quads, glutes, and hamstrings. Builds single-leg strength, balance, and overall leg endurance.",
    instructions: "1. Stand upright holding a dumbbell in each hand at your sides.\n2. Take a large step forward with one foot and lower your back knee toward the floor.\n3. Descend until both knees are at roughly 90-degree angles.\n4. Drive through your front heel to step forward into the next lunge with the opposite leg.\n5. Continue alternating legs as you walk forward.\n6. Keep your torso upright and core engaged throughout the movement."
  },
  "Assisted Dip": {
    description: "A machine-assisted dip that helps you perform the dip motion with reduced bodyweight, targeting the chest and triceps. Perfect for building up to unassisted dips.",
    instructions: "1. Set the desired counterweight on the assisted dip machine.\n2. Grip the dip handles and place your knees or feet on the assistance pad.\n3. Start at the top with arms fully extended.\n4. Lower your body by bending your elbows until your upper arms are at least parallel to the floor.\n5. Press back up to full arm extension, squeezing your chest and triceps.\n6. Keep your torso slightly forward and core engaged throughout."
  },
  "Single-Arm Cable Curl": {
    description: "A unilateral bicep curl using a cable machine for constant tension throughout the range of motion. Excellent for fixing bicep imbalances and maximizing the contraction.",
    instructions: "1. Attach a single handle to a low cable pulley and stand facing the machine.\n2. Grab the handle with one hand, arm fully extended, palm facing up.\n3. Curl the handle toward your shoulder by flexing your bicep.\n4. Squeeze hard at the top of the movement.\n5. Lower the handle slowly back to full extension.\n6. Complete all reps on one arm before switching to the other."
  },
  "Neutral-Grip Pulldown": {
    description: "A lat pulldown using a neutral (palms facing each other) grip attachment, targeting the lats with reduced shoulder and wrist stress. A great alternative to standard pulldowns.",
    instructions: "1. Attach a neutral-grip (V-bar or parallel) handle to the lat pulldown machine.\n2. Sit down with thighs secured under the pads and grab the handles with palms facing each other.\n3. Lean back slightly and pull the handles down to your upper chest.\n4. Squeeze your lats at the bottom of the movement.\n5. Slowly extend your arms back to the starting position.\n6. Avoid using momentum or leaning too far back."
  },
  "Lying Leg Curl": {
    description: "A machine hamstring exercise performed lying face down, isolating the hamstrings through knee flexion. A fundamental exercise for hamstring development and knee stability.",
    instructions: "1. Lie face down on the lying leg curl machine with the pad resting just above your heels.\n2. Adjust the machine so your knees are aligned with the pivot point.\n3. Curl your heels toward your glutes by contracting your hamstrings.\n4. Squeeze at the top for a brief hold.\n5. Lower the weight back down under control without letting the stack rest.\n6. Keep your hips flat against the pad and avoid arching your lower back."
  },
  "Seated Face Pull": {
    description: "A face pull performed from a seated position for extra stability, targeting the rear delts and rotator cuff. The seated position eliminates body English for stricter form.",
    instructions: "1. Sit at a cable station with a rope attachment set at face height.\n2. Grab both ends of the rope with an overhand grip and lean back slightly.\n3. Pull the rope toward your face by driving your elbows high and wide.\n4. Rotate your hands outward at the end of the pull so your knuckles face the ceiling.\n5. Squeeze your rear delts and hold briefly.\n6. Return the rope forward slowly and repeat with controlled reps."
  },
  "Single-Arm Rope Tricep Extension": {
    description: "A unilateral cable tricep extension using a rope handle, allowing focused work on each arm independently. Great for correcting imbalances and maximizing tricep contraction.",
    instructions: "1. Attach a rope handle to a high cable pulley.\n2. Grab one end of the rope with one hand, elbow tucked at your side.\n3. Extend your arm downward by straightening your elbow until your arm is fully locked out.\n4. Squeeze your tricep hard at the bottom.\n5. Slowly bend your elbow to return to the starting position.\n6. Complete all reps on one arm before switching."
  },
  "Lat Pulldown": {
    description: "A cable machine exercise that mimics the pull-up motion, primarily targeting the latissimus dorsi for building a wide back. A foundational back exercise for all levels.",
    instructions: "1. Sit at the lat pulldown machine and secure your thighs under the pads.\n2. Grip the bar with a wide overhand grip, arms fully extended overhead.\n3. Lean back slightly and pull the bar down to your upper chest.\n4. Squeeze your lats at the bottom, driving your elbows down and back.\n5. Slowly extend your arms back to the starting position.\n6. Avoid jerking the weight or leaning too far back."
  },
  "Military Press": {
    description: "A strict standing barbell overhead press with feet together, emphasizing pure shoulder strength and core stability. A classic test of overhead pressing ability.",
    instructions: "1. Set the barbell at collarbone height in a rack and grip it at shoulder width.\n2. Unrack the bar and step back with feet together or hip-width apart.\n3. Hold the bar at your front shoulders with elbows slightly forward.\n4. Press the bar straight overhead, moving your head back to clear the bar path.\n5. Lock out with arms fully extended and head pushed forward.\n6. Lower the bar back to your shoulders under control."
  },
  "Cable Flye": {
    description: "A chest isolation exercise using cable machines that provides constant tension throughout the movement. Superb for targeting the inner chest and getting a deep pec stretch.",
    instructions: "1. Set both cable pulleys to about shoulder height and stand in the center.\n2. Grip a handle in each hand and step forward with a slight forward lean.\n3. Start with arms extended out to the sides, palms facing forward, slight bend in your elbows.\n4. Bring your hands together in front of your chest in a hugging motion.\n5. Squeeze your chest hard when your hands meet at the center.\n6. Open your arms back to the starting position slowly, feeling the stretch in your pecs."
  },
  "Dumbbell Supinated Curl": {
    description: "A dumbbell curl performed with palms facing up (supinated) throughout, maximizing bicep short head and overall peak activation. A go-to movement for well-rounded bicep development.",
    instructions: "1. Stand holding a dumbbell in each hand with palms facing forward (supinated grip).\n2. Keep your elbows pinned to your sides.\n3. Curl both dumbbells upward simultaneously, maintaining the supinated grip.\n4. Squeeze your biceps hard at the top of the curl.\n5. Lower the dumbbells slowly back to full arm extension.\n6. Keep your torso upright and avoid using momentum."
  },
  "Single-Leg Leg Extension": {
    description: "A unilateral leg extension that isolates each quad independently to address muscle imbalances. Allows you to focus on each leg with full attention and maximum contraction.",
    instructions: "1. Sit in the leg extension machine and adjust it so your knees align with the pivot point.\n2. Hook one ankle behind the pad, keeping the other foot relaxed.\n3. Extend your working leg upward until it is fully straight.\n4. Squeeze your quad hard at the top for a one-second hold.\n5. Lower the weight slowly back down without letting the stack rest.\n6. Complete all reps on one leg before switching to the other."
  },
  "Single-Leg Lying Leg Curl": {
    description: "A unilateral lying leg curl that isolates each hamstring independently for balanced development. Essential for identifying and correcting strength imbalances between legs.",
    instructions: "1. Lie face down on the lying leg curl machine.\n2. Position one ankle under the pad with the other leg relaxed.\n3. Curl your working heel toward your glute by contracting your hamstring.\n4. Squeeze at the top for a brief hold.\n5. Lower the weight back down slowly under control.\n6. Complete all reps on one leg before switching."
  },
  "Machine Seated Hip Abduction": {
    description: "A seated machine exercise that targets the outer glutes and hip abductors by pressing your legs outward against resistance. Great for glute activation and hip stability.",
    instructions: "1. Sit in the hip abduction machine with your back against the pad.\n2. Place your legs against the inside of the thigh pads.\n3. Press your legs outward against the resistance by squeezing your outer glutes.\n4. Push out as far as your range of motion allows.\n5. Hold the open position briefly and squeeze.\n6. Return your legs together slowly under control."
  },
  "Crunch": {
    description: "A classic core exercise that targets the upper rectus abdominis through spinal flexion. A simple but effective movement for building visible abdominal definition.",
    instructions: "1. Lie on your back with knees bent and feet flat on the floor.\n2. Place your hands lightly behind your head or across your chest.\n3. Curl your upper body off the floor by contracting your abs.\n4. Lift your shoulder blades off the ground, focusing on squeezing your abs.\n5. Hold the top position briefly, then lower back down under control.\n6. Avoid pulling on your neck and keep your lower back on the floor."
  },
  "Plank": {
    description: "An isometric core exercise that strengthens the entire abdominal wall, lower back, and shoulders. The foundation of core stability training.",
    instructions: "1. Get into a forearm plank position with elbows directly under your shoulders.\n2. Extend your legs behind you, supporting your weight on your toes.\n3. Keep your body in a perfectly straight line from head to heels.\n4. Brace your core, squeeze your glutes, and keep your hips level.\n5. Hold the position for the prescribed time while breathing steadily.\n6. Avoid letting your hips sag or pike up during the hold."
  },
  "Dumbbell Bench Press": {
    description: "A bench press variation using dumbbells that allows a greater range of motion and independent arm movement. Excellent for balanced chest development and shoulder-friendly pressing.",
    instructions: "1. Sit on a flat bench with a dumbbell in each hand, resting them on your thighs.\n2. Kick the dumbbells up as you lie back, holding them at chest height.\n3. Press the dumbbells up until your arms are fully extended above your chest.\n4. Lower the dumbbells to the sides of your chest with elbows at roughly 45 degrees.\n5. Press back up to full extension, squeezing your chest at the top.\n6. Keep your shoulder blades retracted and feet flat on the floor throughout."
  },
  "Seated Cable Row": {
    description: "A cable rowing exercise performed seated with a V-bar or straight bar, targeting the mid-back and lats. Provides constant tension for superior back thickness development.",
    instructions: "1. Sit at the cable row station with feet on the footplates and knees slightly bent.\n2. Grip the handle with both hands and sit upright with your chest tall.\n3. Pull the handle toward your lower chest by driving your elbows straight back.\n4. Squeeze your shoulder blades together at the fully contracted position.\n5. Slowly extend your arms back to the starting position.\n6. Keep your torso upright and avoid excessive rocking."
  },
  "Reverse Lunge": {
    description: "A lunge performed by stepping backward, which is generally more knee-friendly while targeting the quads, glutes, and hamstrings. Great for building single-leg strength and stability.",
    instructions: "1. Stand tall holding dumbbells at your sides or a barbell on your back.\n2. Step one foot backward and lower your back knee toward the floor.\n3. Descend until both knees form roughly 90-degree angles.\n4. Push through your front heel to drive yourself back to the starting position.\n5. Alternate legs or complete all reps on one side before switching.\n6. Keep your torso upright and core braced throughout."
  },
  "Behind-the-Neck Lat Pulldown": {
    description: "A lat pulldown variation pulling the bar behind the head to the base of the neck, emphasizing the upper lats and teres major. Requires adequate shoulder mobility for safe execution.",
    instructions: "1. Sit at the lat pulldown machine and grip the bar with a wide overhand grip.\n2. Secure your thighs under the pads and sit upright.\n3. Pull the bar down behind your head toward the base of your neck.\n4. Squeeze your lats and upper back at the bottom of the movement.\n5. Extend your arms slowly back to the starting position.\n6. Use a controlled tempo and do not force range of motion beyond what feels comfortable."
  },
  "Spider Curl": {
    description: "A bicep curl performed lying face down on an incline bench with arms hanging straight down, providing maximum bicep isolation. Eliminates all cheating for pure bicep work.",
    instructions: "1. Set an incline bench to about 45 degrees and lie face down with your chest against the pad.\n2. Hold a dumbbell in each hand with arms hanging straight down, palms facing forward.\n3. Curl the dumbbells up by contracting your biceps.\n4. Squeeze hard at the top of the curl.\n5. Lower the dumbbells slowly under control to full arm extension.\n6. Keep your upper arms perpendicular to the floor throughout; do not swing."
  },
  "Dumbbell Skull Crusher": {
    description: "A lying tricep extension using dumbbells, allowing each arm to work independently for balanced tricep development. Hits the long head of the triceps for maximum arm size.",
    instructions: "1. Lie on a flat bench holding a dumbbell in each hand with arms extended above your chest.\n2. Keep your upper arms vertical and stationary.\n3. Bend your elbows to lower the dumbbells toward the sides of your head.\n4. Stop when your forearms are just past parallel to the floor.\n5. Extend your elbows to press the dumbbells back up.\n6. Keep your elbows from flaring out and maintain a slow, controlled tempo."
  },
  "Incline Dumbbell Bench Press": {
    description: "A dumbbell press on an incline bench that targets the upper chest and front delts. A key exercise for building a full, shelf-like upper chest.",
    instructions: "1. Set an adjustable bench to a 30-45 degree incline.\n2. Sit back holding a dumbbell in each hand at shoulder level.\n3. Press the dumbbells up until your arms are fully extended above your upper chest.\n4. Lower the dumbbells slowly to the sides of your upper chest with elbows at about 45 degrees.\n5. Press back up, bringing the dumbbells slightly together at the top.\n6. Keep your shoulder blades retracted and back against the bench throughout."
  },
  "Standing Hammer Curl": {
    description: "A standing dumbbell curl with a neutral grip, targeting the brachialis, brachioradialis, and biceps. Builds forearm and arm thickness with a functional grip position.",
    instructions: "1. Stand tall holding a dumbbell in each hand at your sides, palms facing inward.\n2. Keep your elbows pinned to your sides.\n3. Curl both dumbbells simultaneously with the neutral grip, keeping your palms facing each other.\n4. Squeeze at the top when the dumbbells reach shoulder height.\n5. Lower the dumbbells slowly under control.\n6. Avoid rocking your torso or using momentum to lift the weight."
  },
  "Rope Tricep Pressdown": {
    description: "A cable tricep pressdown using a rope attachment, allowing you to spread the rope at the bottom for a stronger peak contraction. Excellent for hitting all three heads of the triceps.",
    instructions: "1. Attach a rope to a high cable pulley and grab both ends.\n2. Stand facing the machine with elbows tucked to your sides.\n3. Press the rope downward by extending your elbows, spreading the rope apart at the bottom.\n4. Squeeze your triceps hard at full extension.\n5. Slowly return the rope to the starting position, keeping your upper arms stationary.\n6. Avoid leaning over or using your body weight to press the rope down."
  },
  "Leg Press": {
    description: "A machine compound exercise targeting the quads, glutes, and hamstrings with the ability to load heavy weight safely. A cornerstone machine exercise for building leg size.",
    instructions: "1. Sit in the leg press machine with your back and head flat against the pad.\n2. Place your feet about shoulder-width apart on the platform, roughly in the center.\n3. Release the safety handles and lower the platform by bending your knees.\n4. Descend until your knees are at about 90 degrees without letting your lower back lift off the pad.\n5. Press the platform back up by driving through your full foot until your legs are almost fully extended.\n6. Avoid locking out your knees completely at the top."
  },
  "Cable Kickback": {
    description: "A cable glute exercise performed by driving your leg backward against resistance, isolating the glute max. An excellent finishing movement for glute activation and shaping.",
    instructions: "1. Attach an ankle strap to a low cable pulley and secure it around one ankle.\n2. Face the machine and hold onto it for balance.\n3. Kick your strapped leg straight back by squeezing your glute.\n4. Extend your hip fully and squeeze your glute at the top.\n5. Return your leg forward slowly under control.\n6. Complete all reps on one side before switching legs."
  },
  "Cable Crunch": {
    description: "A weighted core exercise performed kneeling at a cable machine, targeting the rectus abdominis with adjustable resistance. Perfect for progressively overloading your ab training.",
    instructions: "1. Attach a rope handle to a high cable pulley and kneel facing the machine.\n2. Hold the rope behind your head with both hands, elbows pointing down.\n3. Crunch your torso downward by flexing your spine, driving your elbows toward your knees.\n4. Squeeze your abs hard at the bottom of the movement.\n5. Slowly return to the upright kneeling position under control.\n6. Keep your hips stationary throughout; only your upper body should move."
  },
  "Barbell Overhead Press": {
    description: "A standing barbell press targeting the shoulders, upper chest, and triceps for total upper body pressing power. A fundamental strength movement for building imposing shoulders.",
    instructions: "1. Set the barbell at collarbone height in a rack and grip it just outside shoulder width.\n2. Unrack the bar and hold it at the front of your shoulders, elbows slightly in front.\n3. Brace your core and squeeze your glutes.\n4. Press the bar straight overhead, clearing your chin by moving your head back slightly.\n5. Lock the bar out overhead with arms fully extended.\n6. Lower the bar back to your shoulders under control and reset."
  },
  "Bayesian Cable Curl": {
    description: "A cable curl performed with your arm behind your body, maximizing the stretch on the long head of the biceps. One of the best exercises for building a tall bicep peak.",
    instructions: "1. Set a cable pulley to a low position and stand facing away from the machine.\n2. Grab the handle with one hand, letting your arm extend behind your body.\n3. Step forward to create tension, keeping your elbow behind your torso.\n4. Curl the handle forward and up by flexing your bicep.\n5. Squeeze at the top, then lower the handle slowly back behind your body.\n6. Complete all reps on one arm before switching to the other."
  },
  "Cable Lateral Raise (both arms)": {
    description: "A bilateral cable lateral raise using two low pulleys simultaneously, targeting both lateral deltoids with constant tension. Efficient for training both shoulders at once with cable resistance.",
    instructions: "1. Stand between two low cable pulleys, grabbing the left handle with your right hand and the right handle with your left hand (cables crossed).\n2. Stand upright with a slight bend in your elbows and cables crossing in front of your body.\n3. Raise both arms out to the sides simultaneously until they reach shoulder height.\n4. Pause at the top and squeeze your lateral delts.\n5. Lower both handles back down slowly under control.\n6. Keep the movement strict and avoid shrugging your traps."
  },
  "Dumbbell Incline Curl": {
    description: "A bicep curl on an incline bench that places the long head of the biceps under maximum stretch for superior muscle activation. Ideal for building the bicep peak and full arm shape.",
    instructions: "1. Set an incline bench to 45-60 degrees and sit back with a dumbbell in each hand.\n2. Let your arms hang straight down with palms facing forward.\n3. Curl both dumbbells up toward your shoulders, keeping your upper arms stationary.\n4. Squeeze your biceps at the top of the movement.\n5. Lower the dumbbells slowly back down to a full stretch at the bottom.\n6. Avoid swinging the weights or lifting your shoulders off the bench."
  },
  "Overhead Dumbbell Tricep Extension": {
    description: "A single or double dumbbell extension overhead that targets the long head of the triceps through a deep stretch. Essential for building complete tricep development from every angle.",
    instructions: "1. Stand or sit holding a dumbbell with both hands, pressing it overhead with arms fully extended.\n2. Keep your elbows pointing forward and close to your head.\n3. Lower the dumbbell behind your head by bending your elbows.\n4. Descend until you feel a deep stretch in your triceps.\n5. Extend your arms back to the starting position, squeezing your triceps at the top.\n6. Keep your upper arms stationary and avoid flaring your elbows out."
  },
  "Machine Lateral Raise": {
    description: "A machine-based lateral raise that provides a fixed movement path for isolating the lateral deltoids. Great for beginners or as a high-rep finisher for shoulder training.",
    instructions: "1. Sit in the machine lateral raise with your arms against the pads or gripping the handles.\n2. Adjust the seat so the pivot point aligns with your shoulder joints.\n3. Raise your arms out to the sides by pressing against the pads until they reach shoulder height.\n4. Squeeze your lateral delts at the top.\n5. Lower back down slowly under control.\n6. Keep your traps relaxed and focus on initiating the movement with your delts."
  },
  "Tricep Dip": {
    description: "A bodyweight exercise performed on parallel bars or a bench, targeting the triceps, chest, and front delts. A classic compound movement for building pushing strength and arm size.",
    instructions: "1. Mount the parallel bars and support yourself with arms fully locked out.\n2. Keep your torso upright to emphasize the triceps (lean forward more for chest emphasis).\n3. Lower your body by bending your elbows until your upper arms are at least parallel to the floor.\n4. Press back up to full arm extension by contracting your triceps.\n5. Keep your elbows fairly close to your body throughout.\n6. Avoid swinging or using momentum to complete the reps."
  },
};
