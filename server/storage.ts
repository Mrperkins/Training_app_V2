import { db } from "./db";
import { eq, and, desc } from "drizzle-orm";
import {
  exercises, programs, programWorkouts, programExercises,
  userPrograms, workoutLogs, setLogs, bodyComposition, dailyCheckIns,
  cardioProfiles, vo2TestResults, cardioPlans, creatineLogs, userProfiles,
  progressPhotos, recompSnapshots, nutritionLogs,
  type Exercise, type InsertExercise,
  type Program, type InsertProgram,
  type ProgramWorkout, type InsertProgramWorkout,
  type ProgramExercise, type InsertProgramExercise,
  type UserProgram, type InsertUserProgram,
  type WorkoutLog, type InsertWorkoutLog,
  type SetLog, type InsertSetLog,
  type BodyComposition, type InsertBodyComposition,
  type DailyCheckIn, type InsertDailyCheckIn,
  type CardioProfile, type InsertCardioProfile,
  type Vo2TestResult, type InsertVo2TestResult,
  type CardioPlan, type InsertCardioPlan,
  type CreatineLog, type InsertCreatineLog,
  type UserProfile, type InsertUserProfile,
  type ProgressPhoto, type InsertProgressPhoto,
  type RecompSnapshot, type InsertRecompSnapshot,
  type NutritionLog, type InsertNutritionLog,
} from "@shared/schema";

export interface IStorage {
  getExercises(): Promise<Exercise[]>;
  getExercise(id: number): Promise<Exercise | undefined>;
  createExercise(exercise: InsertExercise): Promise<Exercise>;
  updateExercise(id: number, data: Partial<Exercise>): Promise<Exercise>;
  getExerciseByName(name: string): Promise<Exercise | undefined>;

  getPrograms(): Promise<Program[]>;
  getProgram(id: number): Promise<Program | undefined>;
  createProgram(program: InsertProgram): Promise<Program>;

  getProgramWorkouts(programId: number): Promise<ProgramWorkout[]>;
  getProgramWorkout(id: number): Promise<ProgramWorkout | undefined>;
  createProgramWorkout(workout: InsertProgramWorkout): Promise<ProgramWorkout>;

  getProgramExercises(programWorkoutId: number): Promise<ProgramExercise[]>;
  createProgramExercise(exercise: InsertProgramExercise): Promise<ProgramExercise>;

  getActiveUserProgram(): Promise<UserProgram | undefined>;
  getUserPrograms(): Promise<UserProgram[]>;
  getUserProgram(id: number): Promise<UserProgram | undefined>;
  createUserProgram(userProgram: InsertUserProgram): Promise<UserProgram>;
  updateUserProgram(id: number, data: Partial<UserProgram>): Promise<UserProgram>;
  deactivateAllUserPrograms(): Promise<void>;

  getWorkoutLogs(userProgramId: number): Promise<WorkoutLog[]>;
  getAllWorkoutLogs(): Promise<WorkoutLog[]>;
  getWorkoutLog(id: number): Promise<WorkoutLog | undefined>;
  createWorkoutLog(log: InsertWorkoutLog): Promise<WorkoutLog>;
  updateWorkoutLog(id: number, data: Partial<WorkoutLog>): Promise<WorkoutLog>;

  getSetLogs(workoutLogId: number): Promise<SetLog[]>;
  getAllSetLogs(): Promise<SetLog[]>;
  createSetLog(log: InsertSetLog): Promise<SetLog>;
  updateSetLog(id: number, data: Partial<SetLog>): Promise<SetLog>;
  getLastSetLogs(exerciseId: number): Promise<SetLog[]>;
  getExerciseSetHistory(exerciseId: number): Promise<SetLog[]>;

  getBodyCompositionEntries(): Promise<BodyComposition[]>;
  createBodyComposition(entry: InsertBodyComposition): Promise<BodyComposition>;
  deleteBodyComposition(id: number): Promise<void>;

  getDailyCheckIns(): Promise<DailyCheckIn[]>;
  getLatestCheckIn(): Promise<DailyCheckIn | undefined>;
  createDailyCheckIn(entry: InsertDailyCheckIn): Promise<DailyCheckIn>;
  deleteDailyCheckIn(id: number): Promise<void>;

  getCardioProfile(): Promise<CardioProfile | undefined>;
  upsertCardioProfile(data: InsertCardioProfile): Promise<CardioProfile>;
  createVo2TestResult(data: InsertVo2TestResult): Promise<Vo2TestResult>;
  getVo2TestResults(): Promise<Vo2TestResult[]>;
  getActiveCardioPlan(): Promise<CardioPlan | undefined>;
  createCardioPlan(data: InsertCardioPlan): Promise<CardioPlan>;
  getCardioPlans(): Promise<CardioPlan[]>;

  getCreatineLogs(): Promise<CreatineLog[]>;
  getCreatineLogByDate(logDate: string): Promise<CreatineLog | undefined>;
  upsertCreatineLog(data: InsertCreatineLog): Promise<CreatineLog>;
  deleteCreatineLog(id: number): Promise<void>;

  getUserProfile(): Promise<UserProfile | undefined>;
  upsertUserProfile(data: InsertUserProfile): Promise<UserProfile>;

  getProgressPhotos(): Promise<ProgressPhoto[]>;
  getProgressPhoto(id: number): Promise<ProgressPhoto | undefined>;
  createProgressPhoto(data: InsertProgressPhoto): Promise<ProgressPhoto>;
  updateProgressPhoto(id: number, data: Partial<ProgressPhoto>): Promise<ProgressPhoto>;
  deleteProgressPhoto(id: number): Promise<void>;

  getRecompSnapshots(): Promise<RecompSnapshot[]>;
  createRecompSnapshot(data: InsertRecompSnapshot): Promise<RecompSnapshot>;

  getNutritionLogsByDate(logDate: string): Promise<NutritionLog[]>;
  getAllNutritionLogs(): Promise<NutritionLog[]>;
  createNutritionLog(data: InsertNutritionLog): Promise<NutritionLog>;
  deleteNutritionLog(id: number): Promise<void>;
}

export class DatabaseStorage implements IStorage {
  async getExercises(): Promise<Exercise[]> {
    return db.select().from(exercises);
  }

  async getExercise(id: number): Promise<Exercise | undefined> {
    const [exercise] = await db.select().from(exercises).where(eq(exercises.id, id));
    return exercise;
  }

  async createExercise(exercise: InsertExercise): Promise<Exercise> {
    const [created] = await db.insert(exercises).values(exercise).returning();
    return created;
  }

  async updateExercise(id: number, data: Partial<Exercise>): Promise<Exercise> {
    const [updated] = await db.update(exercises).set(data).where(eq(exercises.id, id)).returning();
    return updated;
  }

  async getExerciseByName(name: string): Promise<Exercise | undefined> {
    const [exercise] = await db.select().from(exercises).where(eq(exercises.name, name));
    return exercise;
  }

  async getPrograms(): Promise<Program[]> {
    return db.select().from(programs);
  }

  async getProgram(id: number): Promise<Program | undefined> {
    const [program] = await db.select().from(programs).where(eq(programs.id, id));
    return program;
  }

  async createProgram(program: InsertProgram): Promise<Program> {
    const [created] = await db.insert(programs).values(program).returning();
    return created;
  }

  async getProgramWorkouts(programId: number): Promise<ProgramWorkout[]> {
    return db.select().from(programWorkouts).where(eq(programWorkouts.programId, programId));
  }

  async getProgramWorkout(id: number): Promise<ProgramWorkout | undefined> {
    const [workout] = await db.select().from(programWorkouts).where(eq(programWorkouts.id, id));
    return workout;
  }

  async createProgramWorkout(workout: InsertProgramWorkout): Promise<ProgramWorkout> {
    const [created] = await db.insert(programWorkouts).values(workout).returning();
    return created;
  }

  async getProgramExercises(programWorkoutId: number): Promise<ProgramExercise[]> {
    return db.select().from(programExercises).where(eq(programExercises.programWorkoutId, programWorkoutId));
  }

  async createProgramExercise(exercise: InsertProgramExercise): Promise<ProgramExercise> {
    const [created] = await db.insert(programExercises).values(exercise).returning();
    return created;
  }

  async getActiveUserProgram(): Promise<UserProgram | undefined> {
    const [active] = await db.select().from(userPrograms).where(eq(userPrograms.isActive, true));
    return active;
  }

  async getUserPrograms(): Promise<UserProgram[]> {
    return db.select().from(userPrograms).orderBy(desc(userPrograms.startedAt));
  }

  async getUserProgram(id: number): Promise<UserProgram | undefined> {
    const [up] = await db.select().from(userPrograms).where(eq(userPrograms.id, id));
    return up;
  }

  async createUserProgram(userProgram: InsertUserProgram): Promise<UserProgram> {
    const [created] = await db.insert(userPrograms).values(userProgram).returning();
    return created;
  }

  async updateUserProgram(id: number, data: Partial<UserProgram>): Promise<UserProgram> {
    const [updated] = await db.update(userPrograms).set(data).where(eq(userPrograms.id, id)).returning();
    return updated;
  }

  async deactivateAllUserPrograms(): Promise<void> {
    await db.update(userPrograms).set({ isActive: false });
  }

  async getWorkoutLogs(userProgramId: number): Promise<WorkoutLog[]> {
    return db.select().from(workoutLogs).where(eq(workoutLogs.userProgramId, userProgramId)).orderBy(desc(workoutLogs.completedAt));
  }

  async getAllWorkoutLogs(): Promise<WorkoutLog[]> {
    return db.select().from(workoutLogs).orderBy(desc(workoutLogs.completedAt));
  }

  async getWorkoutLog(id: number): Promise<WorkoutLog | undefined> {
    const [log] = await db.select().from(workoutLogs).where(eq(workoutLogs.id, id));
    return log;
  }

  async createWorkoutLog(log: InsertWorkoutLog): Promise<WorkoutLog> {
    const [created] = await db.insert(workoutLogs).values(log).returning();
    return created;
  }

  async updateWorkoutLog(id: number, data: Partial<WorkoutLog>): Promise<WorkoutLog> {
    const [updated] = await db.update(workoutLogs).set(data).where(eq(workoutLogs.id, id)).returning();
    return updated;
  }

  async getSetLogs(workoutLogId: number): Promise<SetLog[]> {
    return db.select().from(setLogs).where(eq(setLogs.workoutLogId, workoutLogId));
  }

  async getAllSetLogs(): Promise<SetLog[]> {
    return db.select().from(setLogs);
  }

  async createSetLog(log: InsertSetLog): Promise<SetLog> {
    const [created] = await db.insert(setLogs).values(log).returning();
    return created;
  }

  async updateSetLog(id: number, data: Partial<SetLog>): Promise<SetLog> {
    const [updated] = await db.update(setLogs).set(data).where(eq(setLogs.id, id)).returning();
    return updated;
  }

  async getLastSetLogs(exerciseId: number): Promise<SetLog[]> {
    return db.select().from(setLogs)
      .where(and(eq(setLogs.exerciseId, exerciseId), eq(setLogs.completed, true)))
      .orderBy(desc(setLogs.id))
      .limit(10);
  }

  async getExerciseSetHistory(exerciseId: number): Promise<SetLog[]> {
    return db.select().from(setLogs)
      .where(and(eq(setLogs.exerciseId, exerciseId), eq(setLogs.completed, true)))
      .orderBy(desc(setLogs.id))
      .limit(50);
  }

  async getBodyCompositionEntries(): Promise<BodyComposition[]> {
    return db.select().from(bodyComposition).orderBy(desc(bodyComposition.recordedAt));
  }

  async createBodyComposition(entry: InsertBodyComposition): Promise<BodyComposition> {
    const [created] = await db.insert(bodyComposition).values(entry).returning();
    return created;
  }

  async deleteBodyComposition(id: number): Promise<void> {
    await db.delete(bodyComposition).where(eq(bodyComposition.id, id));
  }

  async getDailyCheckIns(): Promise<DailyCheckIn[]> {
    return db.select().from(dailyCheckIns).orderBy(desc(dailyCheckIns.recordedAt));
  }

  async getLatestCheckIn(): Promise<DailyCheckIn | undefined> {
    const [latest] = await db.select().from(dailyCheckIns).orderBy(desc(dailyCheckIns.recordedAt)).limit(1);
    return latest;
  }

  async createDailyCheckIn(entry: InsertDailyCheckIn): Promise<DailyCheckIn> {
    const [created] = await db.insert(dailyCheckIns).values(entry).returning();
    return created;
  }

  async deleteDailyCheckIn(id: number): Promise<void> {
    await db.delete(dailyCheckIns).where(eq(dailyCheckIns.id, id));
  }

  async getCardioProfile(): Promise<CardioProfile | undefined> {
    const [profile] = await db.select().from(cardioProfiles).limit(1);
    return profile;
  }

  async upsertCardioProfile(data: InsertCardioProfile): Promise<CardioProfile> {
    const existing = await this.getCardioProfile();
    if (existing) {
      const [updated] = await db.update(cardioProfiles).set(data).where(eq(cardioProfiles.id, existing.id)).returning();
      return updated;
    }
    const [created] = await db.insert(cardioProfiles).values(data).returning();
    return created;
  }

  async createVo2TestResult(data: InsertVo2TestResult): Promise<Vo2TestResult> {
    const [created] = await db.insert(vo2TestResults).values(data).returning();
    return created;
  }

  async getVo2TestResults(): Promise<Vo2TestResult[]> {
    return db.select().from(vo2TestResults).orderBy(desc(vo2TestResults.recordedAt));
  }

  async getActiveCardioPlan(): Promise<CardioPlan | undefined> {
    const [plan] = await db.select().from(cardioPlans).where(eq(cardioPlans.isActive, true)).orderBy(desc(cardioPlans.createdAt)).limit(1);
    return plan;
  }

  async createCardioPlan(data: InsertCardioPlan): Promise<CardioPlan> {
    await db.update(cardioPlans).set({ isActive: false });
    const [created] = await db.insert(cardioPlans).values(data).returning();
    return created;
  }

  async getCardioPlans(): Promise<CardioPlan[]> {
    return db.select().from(cardioPlans).orderBy(desc(cardioPlans.createdAt));
  }

  async getCreatineLogs(): Promise<CreatineLog[]> {
    return db.select().from(creatineLogs).orderBy(desc(creatineLogs.logDate));
  }

  async getCreatineLogByDate(logDate: string): Promise<CreatineLog | undefined> {
    const [log] = await db.select().from(creatineLogs).where(eq(creatineLogs.logDate, logDate)).limit(1);
    return log;
  }

  async upsertCreatineLog(data: InsertCreatineLog): Promise<CreatineLog> {
    const existing = await this.getCreatineLogByDate(data.logDate);
    if (existing) {
      const [updated] = await db.update(creatineLogs)
        .set({ doseG: data.doseG, notes: data.notes })
        .where(eq(creatineLogs.id, existing.id))
        .returning();
      return updated;
    }
    const [created] = await db.insert(creatineLogs).values(data).returning();
    return created;
  }

  async deleteCreatineLog(id: number): Promise<void> {
    await db.delete(creatineLogs).where(eq(creatineLogs.id, id));
  }

  async getUserProfile(): Promise<UserProfile | undefined> {
    const [profile] = await db.select().from(userProfiles).limit(1);
    return profile;
  }

  async upsertUserProfile(data: InsertUserProfile): Promise<UserProfile> {
    const existing = await this.getUserProfile();
    if (existing) {
      const [updated] = await db.update(userProfiles)
        .set({ ...data, updatedAt: new Date() })
        .where(eq(userProfiles.id, existing.id))
        .returning();
      return updated;
    }
    const [created] = await db.insert(userProfiles).values(data).returning();
    return created;
  }

  async getProgressPhotos(): Promise<ProgressPhoto[]> {
    return db.select().from(progressPhotos).orderBy(desc(progressPhotos.recordedAt));
  }

  async getProgressPhoto(id: number): Promise<ProgressPhoto | undefined> {
    const [photo] = await db.select().from(progressPhotos).where(eq(progressPhotos.id, id));
    return photo;
  }

  async createProgressPhoto(data: InsertProgressPhoto): Promise<ProgressPhoto> {
    const [created] = await db.insert(progressPhotos).values(data).returning();
    return created;
  }

  async updateProgressPhoto(id: number, data: Partial<ProgressPhoto>): Promise<ProgressPhoto> {
    const [updated] = await db.update(progressPhotos).set(data).where(eq(progressPhotos.id, id)).returning();
    return updated;
  }

  async deleteProgressPhoto(id: number): Promise<void> {
    await db.delete(progressPhotos).where(eq(progressPhotos.id, id));
  }

  async getRecompSnapshots(): Promise<RecompSnapshot[]> {
    return db.select().from(recompSnapshots).orderBy(desc(recompSnapshots.recordedAt));
  }

  async createRecompSnapshot(data: InsertRecompSnapshot): Promise<RecompSnapshot> {
    const [created] = await db.insert(recompSnapshots).values(data).returning();
    return created;
  }

  async getNutritionLogsByDate(logDate: string): Promise<NutritionLog[]> {
    return db.select().from(nutritionLogs).where(eq(nutritionLogs.logDate, logDate)).orderBy(desc(nutritionLogs.createdAt));
  }

  async getAllNutritionLogs(): Promise<NutritionLog[]> {
    return db.select().from(nutritionLogs).orderBy(desc(nutritionLogs.createdAt));
  }

  async createNutritionLog(data: InsertNutritionLog): Promise<NutritionLog> {
    const [created] = await db.insert(nutritionLogs).values(data).returning();
    return created;
  }

  async deleteNutritionLog(id: number): Promise<void> {
    await db.delete(nutritionLogs).where(eq(nutritionLogs.id, id));
  }
}

export const storage = new DatabaseStorage();
