import type { Express } from "express";
import { type Server } from "http";
import { storage } from "./storage";
import { seedDatabase } from "./seed";
import { insertBodyCompositionSchema, insertSetLogSchema, insertWorkoutLogSchema, insertUserProgramSchema } from "@shared/schema";
import { z } from "zod";

const updateUserProgramSchema = z.object({
  currentWeek: z.number().int().min(1).optional(),
  currentDay: z.number().int().min(1).optional(),
  isActive: z.boolean().optional(),
});

const updateWorkoutLogSchema = z.object({
  duration: z.number().int().min(0).optional(),
  notes: z.string().optional(),
});

const updateSetLogSchema = z.object({
  weight: z.number().min(0).optional(),
  reps: z.number().int().min(0).optional(),
  rpe: z.number().min(0).max(10).optional(),
  completed: z.boolean().optional(),
});

export async function registerRoutes(
  httpServer: Server,
  app: Express
): Promise<Server> {
  await seedDatabase(storage);

  app.get("/api/exercises", async (_req, res) => {
    const data = await storage.getExercises();
    res.json(data);
  });

  app.get("/api/exercises/:id", async (req, res) => {
    const exercise = await storage.getExercise(Number(req.params.id));
    if (!exercise) return res.status(404).json({ message: "Exercise not found" });
    res.json(exercise);
  });

  app.get("/api/programs", async (_req, res) => {
    const data = await storage.getPrograms();
    res.json(data);
  });

  app.get("/api/programs/:id", async (req, res) => {
    const program = await storage.getProgram(Number(req.params.id));
    if (!program) return res.status(404).json({ message: "Program not found" });
    res.json(program);
  });

  app.get("/api/programs/:id/workouts", async (req, res) => {
    const workouts = await storage.getProgramWorkouts(Number(req.params.id));
    res.json(workouts);
  });

  app.get("/api/program-workouts/:id/exercises", async (req, res) => {
    const exercises = await storage.getProgramExercises(Number(req.params.id));
    res.json(exercises);
  });

  app.get("/api/active-program", async (_req, res) => {
    const active = await storage.getActiveUserProgram();
    res.json(active || null);
  });

  app.get("/api/user-programs", async (_req, res) => {
    const data = await storage.getUserPrograms();
    res.json(data);
  });

  app.post("/api/user-programs", async (req, res) => {
    const parsed = insertUserProgramSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ message: parsed.error.message });
    await storage.deactivateAllUserPrograms();
    const created = await storage.createUserProgram(parsed.data);
    res.json(created);
  });

  app.patch("/api/user-programs/:id", async (req, res) => {
    const parsed = updateUserProgramSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ message: parsed.error.message });
    const updated = await storage.updateUserProgram(Number(req.params.id), parsed.data);
    res.json(updated);
  });

  app.get("/api/user-programs/:id/workout-logs", async (req, res) => {
    const logs = await storage.getWorkoutLogs(Number(req.params.id));
    res.json(logs);
  });

  app.post("/api/workout-logs", async (req, res) => {
    const parsed = insertWorkoutLogSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ message: parsed.error.message });
    const created = await storage.createWorkoutLog(parsed.data);
    res.json(created);
  });

  app.patch("/api/workout-logs/:id", async (req, res) => {
    const parsed = updateWorkoutLogSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ message: parsed.error.message });
    const updated = await storage.updateWorkoutLog(Number(req.params.id), parsed.data);
    res.json(updated);
  });

  app.get("/api/workout-logs/:id/sets", async (req, res) => {
    const sets = await storage.getSetLogs(Number(req.params.id));
    res.json(sets);
  });

  app.post("/api/set-logs", async (req, res) => {
    const parsed = insertSetLogSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ message: parsed.error.message });
    const created = await storage.createSetLog(parsed.data);
    res.json(created);
  });

  app.patch("/api/set-logs/:id", async (req, res) => {
    const parsed = updateSetLogSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ message: parsed.error.message });
    const updated = await storage.updateSetLog(Number(req.params.id), parsed.data);
    res.json(updated);
  });

  app.get("/api/exercises/:id/last-sets", async (req, res) => {
    const sets = await storage.getLastSetLogs(Number(req.params.id));
    res.json(sets);
  });

  app.get("/api/body-composition", async (_req, res) => {
    const entries = await storage.getBodyCompositionEntries();
    res.json(entries);
  });

  app.post("/api/body-composition", async (req, res) => {
    const parsed = insertBodyCompositionSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ message: parsed.error.message });
    const created = await storage.createBodyComposition(parsed.data);
    res.json(created);
  });

  app.delete("/api/body-composition/:id", async (req, res) => {
    await storage.deleteBodyComposition(Number(req.params.id));
    res.json({ success: true });
  });

  app.get("/api/activity", async (_req, res) => {
    const allLogs = await storage.getAllWorkoutLogs();
    const allUserPrograms = await storage.getUserPrograms();
    const upMap = new Map(allUserPrograms.map(up => [up.id, up]));
    const allPrograms = await storage.getPrograms();
    const progMap = new Map(allPrograms.map(p => [p.id, p]));

    let totalMinutes = 0;
    const enriched: any[] = [];

    for (const log of allLogs) {
      const sets = await storage.getSetLogs(log.id);
      const workout = await storage.getProgramWorkout(log.programWorkoutId);
      const up = upMap.get(log.userProgramId);
      const program = up ? progMap.get(up.programId) : null;
      const volume = sets.reduce((sum, s) => sum + ((s.weight || 0) * (s.reps || 0)), 0);
      if (log.duration) totalMinutes += log.duration;

      enriched.push({
        id: log.id,
        completedAt: log.completedAt,
        duration: log.duration,
        dayLabel: workout?.dayLabel || "Workout",
        programName: program?.name || "Unknown Program",
        volume,
        totalSets: sets.length,
      });
    }

    res.json({
      totalWorkouts: allLogs.length,
      totalMinutes,
      workouts: enriched,
    });
  });

  app.get("/api/dashboard", async (_req, res) => {
    const activeProgram = await storage.getActiveUserProgram();
    const bodyEntries = await storage.getBodyCompositionEntries();
    let totalWorkouts = 0;
    let program = null;
    let recentWorkouts: any[] = [];
    let todayExercises: any[] = [];
    if (activeProgram) {
      const logs = await storage.getWorkoutLogs(activeProgram.id);
      totalWorkouts = logs.length;
      program = await storage.getProgram(activeProgram.programId);

      const recent = logs.slice(0, 5);
      for (const log of recent) {
        const sets = await storage.getSetLogs(log.id);
        const workout = await storage.getProgramWorkout(log.programWorkoutId);
        const volume = sets.reduce((sum, s) => sum + ((s.weight || 0) * (s.reps || 0)), 0);
        const totalReps = sets.reduce((sum, s) => sum + (s.reps || 0), 0);
        recentWorkouts.push({
          id: log.id,
          completedAt: log.completedAt,
          duration: log.duration,
          dayLabel: workout?.dayLabel || "Workout",
          volume,
          totalReps,
          totalSets: sets.length,
        });
      }

      if (program) {
        const workouts = await storage.getProgramWorkouts(program.id);
        const currentWeek = activeProgram.currentWeek;
        const currentDay = activeProgram.currentDay;
        let todayWorkout = workouts.find(w => w.weekNumber === currentWeek && w.dayNumber === currentDay);
        if (!todayWorkout) {
          const availableWeeks = Array.from(new Set(workouts.map(w => w.weekNumber))).sort((a, b) => a - b);
          let templateWeek = availableWeeks[0];
          for (const aw of availableWeeks) {
            if (aw <= currentWeek) templateWeek = aw;
          }
          todayWorkout = workouts.find(w => w.weekNumber === templateWeek && w.dayNumber === currentDay);
        }
        if (todayWorkout) {
          const peList = await storage.getProgramExercises(todayWorkout.id);
          const sorted = peList.sort((a, b) => a.orderIndex - b.orderIndex);
          const allExercises = await storage.getExercises();
          const exMap = new Map(allExercises.map(e => [e.id, e]));
          todayExercises = sorted.map(pe => ({
            id: pe.id,
            name: exMap.get(pe.exerciseId)?.name || "Exercise",
            muscleGroup: exMap.get(pe.exerciseId)?.muscleGroup || "",
            sets: pe.sets,
            reps: pe.reps,
          }));
        }
      }
    }
    res.json({
      activeProgram,
      program,
      totalWorkouts,
      recentWorkouts,
      todayExercises,
      latestBody: bodyEntries[0] || null,
      bodyEntries: bodyEntries.slice(0, 10),
    });
  });

  return httpServer;
}
