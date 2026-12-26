/**
 * Medical-clearance gate.
 *
 * A "yes" on the PAR-Q+ health screen (chest pain on exertion, a heart
 * condition, fainting…) means "see a doctor before you train". Until the flag
 * is cleared, the app must not offer or start a workout. The screen only
 * raised a banner: Home still read "Full session · train as programmed" and
 * the workout opened (launch audit, 2026-12-25).
 *
 * Who clears it: her coach, when she has one. An athlete without a coach
 * confirms herself that a doctor has cleared her; the confirmation is stored
 * in the same audited history as a coach's clearance.
 */
import type { Response } from "express";
import { storage } from "./storage";
import type { ClinicalAssessment } from "@shared/schema";

export const CLEARANCE_CODE = "medical_clearance_required";

export function needsMedicalClearance(
  parq: Pick<ClinicalAssessment, "hasDisqualifier" | "acknowledgedByCoach"> | null | undefined,
): boolean {
  return !!parq?.hasDisqualifier && !parq.acknowledgedByCoach;
}

export async function clearancePending(userId: string): Promise<boolean> {
  return needsMedicalClearance(await storage.getClinicalAssessment(userId, "parq_plus"));
}

/** Sends 423 and returns false while this athlete's health screen is flagged and uncleared. */
export async function assertMedicallyCleared(userId: string, res: Response): Promise<boolean> {
  if (!userId || !(await clearancePending(userId))) return true;
  res.status(423).json({
    code: CLEARANCE_CODE,
    message: "Your health screen flagged something a doctor should check first. Workouts are paused until you're cleared.",
  });
  return false;
}
