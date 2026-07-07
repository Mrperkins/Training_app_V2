/**
 * server/seed-dev-clients.ts
 *
 * Seeds a fixed set of dev coach + client accounts so the local UI always has roster data to render.
 */

import type { IStorage } from "./storage";
import type { IAuthStorage } from "./replit_integrations/auth/storage";
import { db } from "./db";
import { bodyComposition, workoutLogs, coachPayments, subProgramTransitions } from "@shared/schema";
import { eq, and } from "drizzle-orm";
import { classifyExperience } from "@shared/experience-tier";
import { assertDevOnly } from "./replit_integrations/auth";

const FIRST_NAMES = [
  "James","Liam","Noah","Oliver","William","Benjamin","Elijah","Lucas","Mason","Logan",
  "Ethan","Aiden","Jackson","Sebastian","Mateo","Jack","Owen","Theodore","Samuel","Henry",
  "Emma","Olivia","Ava","Sophia","Isabella","Mia","Charlotte","Amelia","Harper","Evelyn",
  "Abigail","Emily","Elizabeth","Sofia","Avery","Ella","Scarlett","Grace","Victoria","Riley",
  "Chris","Jordan","Taylor","Morgan","Alex","Cameron","Casey","Drew","Hayden","Jesse",
  "Kai","Quinn","Sage","River","Remy","Blake","Jamie","Reese","Skyler","Dakota",
];

const LAST_NAMES = [
  "Smith","Johnson","Williams","Brown","Jones","Garcia","Miller","Davis","Wilson","Martinez",
  "Anderson","Taylor","Thomas","Moore","Jackson","Martin","Lee","Perez","Thompson","White",
  "Harris","Sanchez","Clark","Ramirez","Lewis","Robinson","Walker","Young","Allen","King",
  "Wright","Scott","Torres","Nguyen","Hill","Flores","Green","Adams","Nelson","Baker",
  "Hall","Rivera","Campbell","Mitchell","Carter","Roberts","Gomez","Phillips","Evans","Turner",
];

const GOAL_TYPES = ["weight_loss","muscle_gain","recomp","strength","endurance","general_fitness"];
const ACTIVITY_LEVELS = ["sedentary","light","moderate","active","very_active"];
const CLIENT_NOTES = [
  "Recovering from shoulder injury — avoid overhead pressing",
  "Competing in powerlifting in 12 weeks",
  "Prefers morning sessions, works from home",
  "New to lifting, needs form coaching on compounds",
  "Former collegiate athlete, high baseline strength",
  "Weight loss focus, currently on 500 cal deficit",
  "Building for first bodybuilding show",
  "Wants 3x/week full body, limited equipment at home",
  "Has lower back sensitivity — keep DL volume moderate",
  "Vegetarian — high protein targets need creative sourcing",
  "Marathon runner adding strength work for first time",
  "Desk job, lots of hip flexor tightness",
  null, null, null,
];

function pick<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

function randInt(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function randFloat(min: number, max: number, decimals = 1): number {
  return parseFloat((Math.random() * (max - min) + min).toFixed(decimals));
}

function daysAgo(days: number): Date {
  return new Date(Date.now() - days * 86_400_000);
}

// Idempotent dev seed: 60 fake coach clients with body comp, workout history,
// and program assignments. Hard-gated so it can never run in production —
// the names list ("Liam Smith", "Emma Brown", etc.) is verifiably fake test
// data and would corrupt the prod coach roster if it ever leaked through.
export async function seedDummyClients(
  storage: IStorage,
  authStorage: IAuthStorage,
  coachUserId: string,
) {
  assertDevOnly("seedDummyClients");
  // Get seeded programs so we can create realistic workout logs
  const programs = await storage.getPrograms();
  const programsWithWorkouts: Array<{
    programId: number;
    workouts: Array<{ id: number }>;
  }> = [];

  for (const p of programs) {
    const workouts = await storage.getProgramWorkouts(p.id);
    if (workouts.length > 0) {
      programsWithWorkouts.push({ programId: p.id, workouts });
    }
  }

  for (let i = 0; i < 60; i++) {
    const firstName = FIRST_NAMES[i % FIRST_NAMES.length];
    const lastName = LAST_NAMES[i % LAST_NAMES.length];
    const userId = `dev-dummy-client-${String(i + 1).padStart(3, "0")}`;
    const email = `${firstName.toLowerCase()}.${lastName.toLowerCase()}${i + 1}@demo.aithos.fit`;

    // 1. Auth user
    await authStorage.upsertUser({
      id: userId,
      email,
      firstName,
      lastName,
      profileImageUrl: null,
    });

    // 2. User profile with realistic athletic metrics
    const weightLb = randFloat(118, 268);
    const goalType = pick(GOAL_TYPES);
    const targetWeightLb =
      goalType === "weight_loss" ? weightLb - randFloat(10, 50)
      : goalType === "muscle_gain" ? weightLb + randFloat(5, 25)
      : weightLb + randFloat(-5, 5);

    // Task #299 — vary training-age across the bell curve (most clients
    // 0.5-4yr, a few advanced 6-12yr, a few brand-new <6mo) so the
    // experience-tier classifier produces a realistic novice/inter/adv mix.
    const yearsTraining = (() => {
      const r = Math.random();
      if (r < 0.18) return randFloat(0, 0.9, 1);   // novice band
      if (r < 0.78) return randFloat(1, 4, 1);     // intermediate band
      return randFloat(4, 12, 1);                   // advanced band
    })();

    await storage.upsertUserProfile({
      userId,
      role: "athlete",
      name: `${firstName} ${lastName}`,
      age: randInt(18, 54),
      sex: i % 3 === 0 ? "female" : "male",
      heightInches: randFloat(60, 76),
      currentWeightLb: weightLb,
      bodyFatPercent: randFloat(10, 32),
      activityLevel: pick(ACTIVITY_LEVELS),
      goalType,
      targetWeightLb,
      targetTimelineWeeks: randInt(8, 52),
      recommendedCalories: randInt(1800, 3400),
      recommendedProteinG: randInt(130, 240),
      recommendedCarbsG: randInt(140, 380),
      recommendedFatG: randInt(45, 110),
      yearsTraining,
      // Tier needs the workout-count too, but the workout-history block
      // below runs after this one. We seed using yearsTraining + a 0
      // workout count, then the boot-time backfill in routes.ts re-runs
      // the classification once workouts exist. That ordering keeps this
      // function single-pass without an extra UPDATE per client.
      experienceTier: classifyExperience({ yearsTraining, totalWorkouts: 0, weeksTrained: 0 }).tier,
      experienceTierRecomputedAt: new Date(),
      onboardingCompleted: true,
    });

    // 3. Coach-client link (idempotent)
    const existingRel = await storage.getCoachClient(coachUserId, userId);
    if (!existingRel) {
      // Note: `joinedAt` is set by the storage layer (defaultNow) — the
      // insert schema omits it, so we can't backdate from here.
      await storage.addCoachClient({
        coachUserId,
        clientUserId: userId,
        notes: pick(CLIENT_NOTES),
      });
    }

    // 4. Body composition history (4–10 entries over past 90 days)
    const bcCount = randInt(4, 10);
    for (let b = 0; b < bcCount; b++) {
      const daysBack = Math.floor((bcCount - b) * (90 / bcCount));
      const drift = (bcCount - b) * randFloat(0.05, 0.4);
      const w = goalType === "weight_loss"
        ? weightLb + drift
        : goalType === "muscle_gain"
          ? weightLb - drift * 0.3
          : weightLb + (Math.random() > 0.5 ? drift * 0.2 : -drift * 0.2);

      await db.insert(bodyComposition).values({
        userId,
        recordedAt: daysAgo(daysBack),
        weight: parseFloat(w.toFixed(1)),
        bodyFatPercent: parseFloat((randFloat(10, 32) + drift * 0.08).toFixed(1)),
        waistInches: randFloat(27, 42),
      });
    }

    // 5. Workout history — bucket clients into activity tiers
    if (programsWithWorkouts.length > 0) {
      const activityTier = i % 5; // 0=inactive, 1=new, 2=moderate, 3=active, 4=very_active
      const logCount =
        activityTier === 0 ? 0 :
        activityTier === 1 ? randInt(1, 5) :
        activityTier === 2 ? randInt(6, 20) :
        activityTier === 3 ? randInt(21, 50) :
        randInt(51, 100);

      if (logCount > 0) {
        const prog = pick(programsWithWorkouts);
        const userProgram = await storage.createUserProgram({
          userId,
          programId: prog.programId,
          currentWeek: randInt(1, 8),
          currentDay: randInt(1, 4),
          isActive: true,
        });

        for (let w = 0; w < logCount; w++) {
          const workout = pick(prog.workouts);
          // More recent workouts weighted toward the last 30 days
          const daysBack = w < logCount * 0.4
            ? randInt(1, 30)
            : randInt(31, 150);

          await db.insert(workoutLogs).values({
            userProgramId: userProgram.id,
            programWorkoutId: workout.id,
            completedAt: daysAgo(daysBack),
            duration: randInt(28, 95),
          });
        }

        // Task #299 — sprinkle dummy transition rows on a subset of
        // clients so the coach's "Recent Transitions" panel isn't empty
        // on a freshly-seeded environment. Mirrors what the engine
        // would actually write: applied advance + applied hold + one
        // blocked attempt per affected client.
        if (i % 6 === 0) {
          const baseDays = randInt(1, 14);
          await db.insert(subProgramTransitions).values([
            {
              userId,
              userProgramId: userProgram.id,
              fromKey: null,
              toKey: "wed.accumulation",
              trigger: "anchor_date",
              reason: "Initial placement based on event date",
              applied: true,
              evaluatedAt: daysAgo(baseDays + 7),
            },
            {
              userId,
              userProgramId: userProgram.id,
              fromKey: "wed.accumulation",
              toKey: "wed.realization",
              trigger: "anchor_date",
              reason: "Within 14d of event — moving to realization block",
              applied: true,
              evaluatedAt: daysAgo(baseDays),
            },
            {
              userId,
              userProgramId: userProgram.id,
              fromKey: "wed.realization",
              toKey: "wed.transition",
              trigger: "pain24h",
              reason: "Pain check-in elevated; would regress",
              applied: false,
              blockedReason: "Coach blocked transitions for this athlete",
              evaluatedAt: daysAgo(Math.max(0, baseDays - 1)),
            },
          ]);
        }
      }
    }

    // 6. Payment history — monthly subscription payments since joining
    // Monthly rates: $100-$250/month based on client index bucket
    const monthlyRateCents =
      i % 4 === 0 ? 10000 :  // $100
      i % 4 === 1 ? 14900 :  // $149
      i % 4 === 2 ? 19900 :  // $199
      24900;                  // $249

    const joinDaysAgo = randInt(30, 365);
    const monthsAsClient = Math.floor(joinDaysAgo / 30);

    for (let m = 0; m <= monthsAsClient; m++) {
      const daysBack = joinDaysAgo - m * 30;
      if (daysBack < 0) continue;
      const status = daysBack < 5 && Math.random() < 0.1 ? "pending" : "paid";
      const notes = [
        "Monthly coaching subscription",
        "Monthly subscription",
        "Coaching plan - monthly",
        null,
      ][i % 4];
      await db.insert(coachPayments).values({
        coachUserId,
        clientUserId: userId,
        amountCents: monthlyRateCents,
        status,
        note: notes,
        paidAt: daysAgo(daysBack),
      });
    }
  }

  console.log(`[dev] Seeded 60 dummy clients for coach ${coachUserId}`);
}
export async function seedDevPayments(coachUserId: string) {
  assertDevOnly("seedDevPayments");
  const clientLinks = await db.select().from(coachPayments)
    .where(eq(coachPayments.coachUserId, coachUserId));
  if (clientLinks.length > 0) return; // already seeded

  // Fetch all dummy client IDs
  const dummyIds = Array.from({ length: 60 }, (_, i) =>
    `dev-dummy-client-${String(i + 1).padStart(3, "0")}`
  );

  const monthlyRates = [10000, 14900, 19900, 24900];
  const noteOptions = [
    "Monthly coaching subscription",
    "Monthly subscription",
    "Coaching plan - monthly",
    null,
  ];

  for (let i = 0; i < dummyIds.length; i++) {
    const userId = dummyIds[i];
    const monthlyRateCents = monthlyRates[i % 4];
    const joinDaysAgo = randInt(30, 365);
    const monthsAsClient = Math.floor(joinDaysAgo / 30);

    for (let m = 0; m <= monthsAsClient; m++) {
      const daysBack = joinDaysAgo - m * 30;
      if (daysBack < 0) continue;
      const status = daysBack < 5 && Math.random() < 0.1 ? "pending" : "paid";
      await db.insert(coachPayments).values({
        coachUserId,
        clientUserId: userId,
        amountCents: monthlyRateCents,
        status,
        note: noteOptions[i % 4],
        paidAt: daysAgo(daysBack),
      });
    }
  }

  console.log(`[dev] Seeded payments for 60 dummy clients for coach ${coachUserId}`);
}
