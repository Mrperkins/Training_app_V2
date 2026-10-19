/**
 * client/src/pages/video-coach.tsx
 *
 * Page: Video Coach. Top-level route component rendered by the wouter
 * registry in client/src/App.tsx. See AUDIT_REPORT.md for the
 * pre-launch audit notes covering every page in this directory.
 */

import { useState, useRef, useCallback, useEffect, useMemo } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import {
  Video, Camera, Play, Square, RotateCcw, Check, X,
  Eye, AlertTriangle, TrendingUp, Target, Sparkles,
  CircleCheck, CircleAlert, Loader2, Upload, MessageSquare,
  ShieldAlert, Volume2, VolumeX, Settings as SettingsIcon,
} from "lucide-react";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription, SheetTrigger } from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Link, useLocation } from "wouter";
import type { Exercise, ProgramExercise, SetLog, UserProgram, Program } from "@shared/schema";
import { useVoiceCues, exerciseContextKeys } from "@/lib/cue-engine";
import { useTacticalAudio, emitTacticalEvent } from "@/lib/tactical-audio";
import { VoiceSettingsSheet } from "@/components/voice-settings-sheet";
import { VoiceCoachIntro } from "@/components/voice-coach-intro";

interface Landmark { x: number; y: number; z?: number; visibility: number }

interface JointAngles {
  leftKnee: number;
  rightKnee: number;
  leftHip: number;
  rightHip: number;
  leftElbow: number;
  rightElbow: number;
  leftShoulder: number;
  rightShoulder: number;
  leftAnkle: number;
  rightAnkle: number;
  torsoAngle: number;
}

interface FormFeedback {
  analysis: string;
  score: number;
  tips: string[];
  goodPoints: string[];
}

// MediaPipe Pose landmark indices used by the validators below.
const LM = {
  NOSE: 0,
  L_SHOULDER: 11, R_SHOULDER: 12,
  L_ELBOW: 13, R_ELBOW: 14,
  L_WRIST: 15, R_WRIST: 16,
  L_HIP: 23, R_HIP: 24,
  L_KNEE: 25, R_KNEE: 26,
  L_ANKLE: 27, R_ANKLE: 28,
  L_HEEL: 29, R_HEEL: 30,
  L_FOOT_INDEX: 31, R_FOOT_INDEX: 32,
};

const VIS_THRESHOLD = 0.55;

interface ExerciseConfig {
  primaryJoint: "knee" | "elbow" | "hip" | "shoulder" | "ankle";
  // Both ends — going below downThreshold = "down" candidate, above upThreshold = "up" candidate.
  downThreshold: number;
  upThreshold: number;
  // Min ms the joint must dwell at each end before transitioning. Stops blips/swings counting.
  dwellMs: number;
  // Landmarks that MUST be visible (>= VIS_THRESHOLD) for any rep to count.
  requiredLandmarks: number[];
  // Returns null if framing is fine, else a short hint to show the user.
  framingHint: (lm: Landmark[]) => string | null;
  // Preferred camera orientation. "side" lifts read joint angles cleanly only when the
  // athlete is rotated 90° to the camera (RDL, deadlift, hip thrust, calf raise, row).
  // "front" lifts need the athlete facing the camera so left/right symmetry is visible
  // (lateral raise, overhead press). "either" skips the orientation check entirely.
  preferredOrientation: "front" | "side" | "either";
  // Returns true if the *secondary* joint pattern corroborates the primary. Stops arm waves
  // counting as squats etc. by requiring a second body part to actually move.
  corroborate: (a: JointAngles, phase: "down" | "up") => boolean;
  formChecks: string[];
}

function vis(lm: Landmark[], idx: number): boolean {
  const p = lm[idx];
  return !!p && (p.visibility ?? 0) >= VIS_THRESHOLD;
}

function allVisible(lm: Landmark[], indices: number[]): boolean {
  return indices.every(i => vis(lm, i));
}

// Standing posture: hips clearly above knees, shoulders clearly above hips. Y grows downward.
function isStanding(lm: Landmark[]): boolean {
  const lHip = lm[LM.L_HIP], rHip = lm[LM.R_HIP];
  const lKnee = lm[LM.L_KNEE], rKnee = lm[LM.R_KNEE];
  const lSh = lm[LM.L_SHOULDER], rSh = lm[LM.R_SHOULDER];
  if (!lHip || !rHip || !lKnee || !rKnee || !lSh || !rSh) return false;
  const hipY = (lHip.y + rHip.y) / 2;
  const kneeY = (lKnee.y + rKnee.y) / 2;
  const shY = (lSh.y + rSh.y) / 2;
  return hipY < kneeY - 0.05 && shY < hipY - 0.05;
}

function fullBodyVisible(lm: Landmark[]): string | null {
  const need = [LM.L_SHOULDER, LM.R_SHOULDER, LM.L_HIP, LM.R_HIP, LM.L_KNEE, LM.R_KNEE, LM.L_ANKLE, LM.R_ANKLE];
  if (!allVisible(lm, need)) return "Step back so we can see your full body";
  if (!isStanding(lm)) return "Get into starting position";
  return null;
}

function upperBodyVisible(lm: Landmark[]): string | null {
  const need = [LM.L_SHOULDER, LM.R_SHOULDER, LM.L_ELBOW, LM.R_ELBOW, LM.L_WRIST, LM.R_WRIST];
  if (!allVisible(lm, need)) return "Frame your upper body so arms are visible";
  return null;
}

// Side-on framing for supine hip-extension lifts (hip thrust, glute bridge).
// We don't require standing posture — the athlete is on the floor / on a bench.
function lyingHingeFraming(lm: Landmark[]): string | null {
  const need = [LM.L_SHOULDER, LM.R_SHOULDER, LM.L_HIP, LM.R_HIP, LM.L_KNEE, LM.R_KNEE];
  if (!allVisible(lm, need)) return "Set up side-on so we can see your shoulder, hip, and knee";
  return null;
}

// Detect whether the athlete is facing the camera ("front") or rotated 90° to it ("side").
// We compare the horizontal span of the shoulders + hips to the torso height (shoulder→hip
// vertical distance). When facing the camera both shoulders and both hips are spread apart
// horizontally, so width/height ≈ 0.6–1.0. When sideways one shoulder occludes the other
// and the same is true for the hips, so width/height collapses below ~0.2. Return "unknown"
// when we don't have confident landmarks or the torso is too small to judge.
function detectOrientation(lm: Landmark[]): "front" | "side" | "unknown" {
  const need = [LM.L_SHOULDER, LM.R_SHOULDER, LM.L_HIP, LM.R_HIP];
  if (!allVisible(lm, need)) return "unknown";
  const lSh = lm[LM.L_SHOULDER], rSh = lm[LM.R_SHOULDER];
  const lHip = lm[LM.L_HIP], rHip = lm[LM.R_HIP];
  const shoulderWidth = Math.abs(lSh.x - rSh.x);
  const hipWidth = Math.abs(lHip.x - rHip.x);
  const avgWidth = (shoulderWidth + hipWidth) / 2;
  const torsoHeight = Math.abs(((lSh.y + rSh.y) / 2) - ((lHip.y + rHip.y) / 2));
  if (torsoHeight < 0.05) return "unknown";
  const ratio = avgWidth / torsoHeight;
  if (ratio > 0.35) return "front";
  if (ratio < 0.18) return "side";
  return "unknown";
}

// Combine the orientation check with the per-exercise framing hint. Orientation comes
// first because if the athlete is the wrong way round, the rest of the hint won't help.
function getFramingHint(lm: Landmark[], config: ExerciseConfig): string | null {
  if (config.preferredOrientation !== "either") {
    const orientation = detectOrientation(lm);
    if (orientation !== "unknown" && orientation !== config.preferredOrientation) {
      return config.preferredOrientation === "side"
        ? "Turn sideways to the camera"
        : "Face the camera";
    }
  }
  return config.framingHint(lm);
}

// Calf raise needs the foot itself in frame so we can read ankle plantarflexion.
function calfRaiseFraming(lm: Landmark[]): string | null {
  const need = [LM.L_KNEE, LM.R_KNEE, LM.L_ANKLE, LM.R_ANKLE, LM.L_FOOT_INDEX, LM.R_FOOT_INDEX];
  if (!allVisible(lm, need)) return "Frame from the side so we can see your knees and feet";
  return null;
}

const EXERCISE_CONFIGS: Record<string, ExerciseConfig> = {
  // Single-leg lower-body lifts. Listed BEFORE "squat" so substring matching in
  // getExerciseConfig (lower.includes(key)) doesn't pick up "squat" first for
  // names like "split squat" or "bulgarian split squat".
  //
  // For all three the working leg flexes deeply while the trailing/support leg
  // moves through a much smaller (or different) range. Math.min(leftKnee,
  // rightKnee) consistently tracks the working leg through the whole rep, so
  // the primary joint is "knee" with the standard min selector. Crucially the
  // corroborate function does NOT require left/right symmetry — split-stance
  // lifts are inherently asymmetric, and the generic detector double-counted
  // because it expected both legs to mirror each other.
  //
  // Bulgarian split squat — rear foot elevated, front leg works. The rear knee
  // stays partially flexed throughout because the bench is behind/below the
  // hip, so up-phase thresholds are intentionally lower than a back squat.
  "bulgarian split squat": {
    primaryJoint: "knee",
    downThreshold: 105, upThreshold: 145, dwellMs: 250,
    requiredLandmarks: [LM.L_HIP, LM.R_HIP, LM.L_KNEE, LM.R_KNEE, LM.L_ANKLE, LM.R_ANKLE],
    framingHint: fullBodyVisible,
    preferredOrientation: "either",
    // Use the more-flexed hip at the bottom (front/working leg) and the more-
    // extended hip at the top (working leg drives back to lockout). Don't
    // demand bilateral hip symmetry.
    corroborate: (a, phase) => phase === "down"
      ? Math.min(a.leftHip, a.rightHip) < 130
      : Math.max(a.leftHip, a.rightHip) > 150,
    formChecks: ["Front knee tracking", "Torso upright", "Even tempo each leg"],
  },
  // Split squat — both feet on the floor in a static lunge stance. Working
  // (front) leg gets the deep ROM; trailing leg also bends but less. Both
  // knees can extend close to straight at the top so upThreshold is higher
  // than the Bulgarian variant.
  "split squat": {
    primaryJoint: "knee",
    downThreshold: 105, upThreshold: 155, dwellMs: 250,
    requiredLandmarks: [LM.L_HIP, LM.R_HIP, LM.L_KNEE, LM.R_KNEE, LM.L_ANKLE, LM.R_ANKLE],
    framingHint: fullBodyVisible,
    preferredOrientation: "either",
    corroborate: (a, phase) => phase === "down"
      ? Math.min(a.leftHip, a.rightHip) < 140
      : Math.max(a.leftHip, a.rightHip) > 155,
    formChecks: ["Front knee tracking", "Torso upright", "Even tempo each leg"],
  },
  // Step-up — athlete drives through one planted leg to stand on a box, then
  // lowers under control. One full up+down cycle = one rep. Working knee goes
  // ~90° (foot just on box) → ~170° (standing tall on box) → back to ~90°
  // when stepping down. Math.min tracks the working leg the whole way.
  "step-up": {
    primaryJoint: "knee",
    downThreshold: 115, upThreshold: 160, dwellMs: 250,
    requiredLandmarks: [LM.L_HIP, LM.R_HIP, LM.L_KNEE, LM.R_KNEE, LM.L_ANKLE, LM.R_ANKLE],
    framingHint: fullBodyVisible,
    preferredOrientation: "either",
    corroborate: (a, phase) => phase === "down"
      ? Math.min(a.leftHip, a.rightHip) < 135
      : Math.max(a.leftHip, a.rightHip) > 155,
    formChecks: ["Drive through working leg", "Stand fully tall at top", "Lower under control"],
  },
  // Space-separated alias so labels like "step up" or "DB step up" match too —
  // substring matching on "step-up" alone won't catch the un-hyphenated form.
  "step up": {
    primaryJoint: "knee",
    downThreshold: 115, upThreshold: 160, dwellMs: 250,
    requiredLandmarks: [LM.L_HIP, LM.R_HIP, LM.L_KNEE, LM.R_KNEE, LM.L_ANKLE, LM.R_ANKLE],
    framingHint: fullBodyVisible,
    preferredOrientation: "either",
    corroborate: (a, phase) => phase === "down"
      ? Math.min(a.leftHip, a.rightHip) < 135
      : Math.max(a.leftHip, a.rightHip) > 155,
    formChecks: ["Drive through working leg", "Stand fully tall at top", "Lower under control"],
  },
  squat: {
    primaryJoint: "knee",
    downThreshold: 100, upThreshold: 160, dwellMs: 200,
    requiredLandmarks: [LM.L_HIP, LM.R_HIP, LM.L_KNEE, LM.R_KNEE, LM.L_ANKLE, LM.R_ANKLE],
    framingHint: fullBodyVisible,
    preferredOrientation: "either",
    // Squat = knees flex AND hips drop together.
    corroborate: (a, phase) => phase === "down"
      ? Math.min(a.leftHip, a.rightHip) < 130
      : Math.min(a.leftHip, a.rightHip) > 150,
    formChecks: ["Knee tracking over toes", "Back angle", "Depth below parallel"],
  },
  // Must be matched BEFORE "deadlift" since "romanian deadlift" also includes "deadlift".
  "romanian deadlift": {
    primaryJoint: "hip",
    downThreshold: 115, upThreshold: 170, dwellMs: 250,
    requiredLandmarks: [LM.L_HIP, LM.R_HIP, LM.L_KNEE, LM.R_KNEE, LM.L_SHOULDER, LM.R_SHOULDER, LM.L_ANKLE, LM.R_ANKLE],
    framingHint: fullBodyVisible,
    preferredOrientation: "side",
    // RDL = hip hinge with mostly straight legs. Knees stay relatively extended throughout
    // (distinguishes it from a conventional deadlift / squat). Reject reps where knees
    // collapse below ~140° at the bottom.
    corroborate: (a, phase) => {
      const minKnee = Math.min(a.leftKnee, a.rightKnee);
      if (minKnee < 140) return false;
      return phase === "down"
        ? Math.min(a.leftHip, a.rightHip) < 125
        : Math.min(a.leftHip, a.rightHip) > 160;
    },
    formChecks: ["Soft knee bend only", "Hip hinge pattern", "Neutral spine"],
  },
  rdl: {
    primaryJoint: "hip",
    downThreshold: 115, upThreshold: 170, dwellMs: 250,
    requiredLandmarks: [LM.L_HIP, LM.R_HIP, LM.L_KNEE, LM.R_KNEE, LM.L_SHOULDER, LM.R_SHOULDER, LM.L_ANKLE, LM.R_ANKLE],
    framingHint: fullBodyVisible,
    preferredOrientation: "side",
    corroborate: (a, phase) => {
      const minKnee = Math.min(a.leftKnee, a.rightKnee);
      if (minKnee < 140) return false;
      return phase === "down"
        ? Math.min(a.leftHip, a.rightHip) < 125
        : Math.min(a.leftHip, a.rightHip) > 160;
    },
    formChecks: ["Soft knee bend only", "Hip hinge pattern", "Neutral spine"],
  },
  deadlift: {
    primaryJoint: "hip",
    downThreshold: 110, upThreshold: 170, dwellMs: 250,
    requiredLandmarks: [LM.L_HIP, LM.R_HIP, LM.L_KNEE, LM.R_KNEE, LM.L_SHOULDER, LM.R_SHOULDER],
    framingHint: fullBodyVisible,
    preferredOrientation: "side",
    // Hip hinge corroborated by knee bend at the bottom.
    corroborate: (a, phase) => phase === "down"
      ? Math.min(a.leftKnee, a.rightKnee) < 160
      : Math.min(a.leftKnee, a.rightKnee) > 165,
    formChecks: ["Back neutrality", "Hip hinge pattern", "Lockout position"],
  },
  lunge: {
    primaryJoint: "knee",
    downThreshold: 100, upThreshold: 160, dwellMs: 200,
    requiredLandmarks: [LM.L_HIP, LM.R_HIP, LM.L_KNEE, LM.R_KNEE, LM.L_ANKLE, LM.R_ANKLE],
    framingHint: fullBodyVisible,
    preferredOrientation: "either",
    corroborate: (a, phase) => phase === "down"
      ? Math.min(a.leftHip, a.rightHip) < 140
      : Math.min(a.leftHip, a.rightHip) > 150,
    formChecks: ["Front knee tracking", "Torso upright", "Step length"],
  },
  "bench press": {
    primaryJoint: "elbow",
    downThreshold: 75, upThreshold: 155, dwellMs: 150,
    requiredLandmarks: [LM.L_SHOULDER, LM.R_SHOULDER, LM.L_ELBOW, LM.R_ELBOW, LM.L_WRIST, LM.R_WRIST],
    framingHint: upperBodyVisible,
    // Bench is supine on a bench — orientation depends on phone placement, so don't force it.
    preferredOrientation: "either",
    // Both elbows must move together — stops a single arm wave from counting.
    corroborate: (a, phase) => Math.abs(a.leftElbow - a.rightElbow) < 35,
    formChecks: ["Elbow tuck angle", "Bar path", "Shoulder blade position"],
  },
  "overhead press": {
    primaryJoint: "elbow",
    downThreshold: 80, upThreshold: 160, dwellMs: 200,
    requiredLandmarks: [LM.L_SHOULDER, LM.R_SHOULDER, LM.L_ELBOW, LM.R_ELBOW, LM.L_WRIST, LM.R_WRIST],
    framingHint: upperBodyVisible,
    preferredOrientation: "front",
    corroborate: (a, phase) => Math.abs(a.leftElbow - a.rightElbow) < 35
      && (phase === "up"
        ? Math.min(a.leftShoulder, a.rightShoulder) > 140
        : Math.min(a.leftShoulder, a.rightShoulder) < 130),
    formChecks: ["Bar path overhead", "Core bracing", "Elbow position"],
  },
  // Acronym alias so labels like "OHP" or "DB OHP" still match the overhead press config.
  ohp: {
    primaryJoint: "elbow",
    downThreshold: 80, upThreshold: 160, dwellMs: 200,
    requiredLandmarks: [LM.L_SHOULDER, LM.R_SHOULDER, LM.L_ELBOW, LM.R_ELBOW, LM.L_WRIST, LM.R_WRIST],
    framingHint: upperBodyVisible,
    preferredOrientation: "front",
    corroborate: (a, phase) => Math.abs(a.leftElbow - a.rightElbow) < 35
      && (phase === "up"
        ? Math.min(a.leftShoulder, a.rightShoulder) > 140
        : Math.min(a.leftShoulder, a.rightShoulder) < 130),
    formChecks: ["Bar path overhead", "Core bracing", "Elbow position"],
  },
  // Catches barbell row, bent-over row, dumbbell row, seated row, etc.
  row: {
    primaryJoint: "elbow",
    downThreshold: 80, upThreshold: 160, dwellMs: 200,
    requiredLandmarks: [LM.L_SHOULDER, LM.R_SHOULDER, LM.L_ELBOW, LM.R_ELBOW, LM.L_WRIST, LM.R_WRIST, LM.L_HIP, LM.R_HIP],
    framingHint: upperBodyVisible,
    // Side view shows the bent-over torso angle and the elbow drive behind the body.
    preferredOrientation: "side",
    // Both elbows must flex roughly together AND the wrists should travel toward the
    // torso (wrist ends up near or behind the shoulder line at the top of the row).
    // This rejects bicep curls (wrists go up to shoulder, not back to hip).
    corroborate: (a, phase) => {
      if (Math.abs(a.leftElbow - a.rightElbow) > 40) return false;
      // At the top of a row, shoulder angle (elbow-shoulder-hip) opens up as the elbow
      // travels behind the body. Require some shoulder extension to corroborate.
      return phase === "up"
        ? Math.max(a.leftShoulder, a.rightShoulder) > 30
        : true;
    },
    formChecks: ["Back angle consistency", "Pulling to hip/chest", "Elbow drive"],
  },
  "pull-up": {
    primaryJoint: "elbow",
    downThreshold: 70, upThreshold: 160, dwellMs: 250,
    requiredLandmarks: [LM.L_SHOULDER, LM.R_SHOULDER, LM.L_ELBOW, LM.R_ELBOW, LM.L_WRIST, LM.R_WRIST, LM.L_HIP, LM.R_HIP],
    framingHint: upperBodyVisible,
    preferredOrientation: "either",
    // Both elbows must flex together. At the top, the shoulder angle (elbow-shoulder-hip)
    // is large because the arms are overhead — distinguishes from a curl/row where the
    // upper arms hang at the sides.
    corroborate: (a, phase) => {
      if (Math.abs(a.leftElbow - a.rightElbow) > 30) return false;
      return Math.min(a.leftShoulder, a.rightShoulder) > 110
        && (phase === "down"
          ? Math.min(a.leftElbow, a.rightElbow) < 80
          : Math.max(a.leftElbow, a.rightElbow) > 150);
    },
    formChecks: ["Full range of motion", "Shoulder engagement", "Body sway"],
  },
  pullup: {
    primaryJoint: "elbow",
    downThreshold: 70, upThreshold: 160, dwellMs: 250,
    requiredLandmarks: [LM.L_SHOULDER, LM.R_SHOULDER, LM.L_ELBOW, LM.R_ELBOW, LM.L_WRIST, LM.R_WRIST, LM.L_HIP, LM.R_HIP],
    framingHint: upperBodyVisible,
    preferredOrientation: "either",
    corroborate: (a, phase) => {
      if (Math.abs(a.leftElbow - a.rightElbow) > 30) return false;
      return Math.min(a.leftShoulder, a.rightShoulder) > 110
        && (phase === "down"
          ? Math.min(a.leftElbow, a.rightElbow) < 80
          : Math.max(a.leftElbow, a.rightElbow) > 150);
    },
    formChecks: ["Full range of motion", "Shoulder engagement", "Body sway"],
  },
  // Space-separated alias ("pull up") — substring of "pull-up" does NOT include this.
  "pull up": {
    primaryJoint: "elbow",
    downThreshold: 70, upThreshold: 160, dwellMs: 250,
    requiredLandmarks: [LM.L_SHOULDER, LM.R_SHOULDER, LM.L_ELBOW, LM.R_ELBOW, LM.L_WRIST, LM.R_WRIST, LM.L_HIP, LM.R_HIP],
    framingHint: upperBodyVisible,
    preferredOrientation: "either",
    corroborate: (a, phase) => {
      if (Math.abs(a.leftElbow - a.rightElbow) > 30) return false;
      return Math.min(a.leftShoulder, a.rightShoulder) > 110
        && (phase === "down"
          ? Math.min(a.leftElbow, a.rightElbow) < 80
          : Math.max(a.leftElbow, a.rightElbow) > 150);
    },
    formChecks: ["Full range of motion", "Shoulder engagement", "Body sway"],
  },
  "lateral raise": {
    primaryJoint: "shoulder",
    // Shoulder angle (elbow-shoulder-hip): arms at sides ≈ 10–20°, arms horizontal ≈ 85–95°.
    // "Down" here means arms-at-sides (small angle), "up" means arms raised to ~horizontal.
    downThreshold: 30, upThreshold: 75, dwellMs: 200,
    requiredLandmarks: [LM.L_SHOULDER, LM.R_SHOULDER, LM.L_ELBOW, LM.R_ELBOW, LM.L_HIP, LM.R_HIP],
    framingHint: upperBodyVisible,
    // Side view collapses both arms onto each other so abduction can't be measured —
    // we need the athlete facing the camera.
    preferredOrientation: "front",
    // Both shoulders must abduct together AND elbows stay relatively extended
    // (rejects an overhead press where elbows are deeply bent).
    corroborate: (a) => {
      if (Math.abs(a.leftShoulder - a.rightShoulder) > 25) return false;
      return Math.min(a.leftElbow, a.rightElbow) > 130;
    },
    formChecks: ["Lead with elbows", "Stop at shoulder height", "Avoid shrugging"],
  },
  // Hip thrust — supine, shoulders on bench, knees bent ~90°, hips drive up to lockout.
  // Hip angle (shoulder-hip-knee) is small at the bottom (~90°) and ~170° at the top.
  // Knees stay bent throughout, which is what distinguishes this from a deadlift/squat.
  "hip thrust": {
    primaryJoint: "hip",
    downThreshold: 120, upThreshold: 160, dwellMs: 250,
    requiredLandmarks: [LM.L_SHOULDER, LM.R_SHOULDER, LM.L_HIP, LM.R_HIP, LM.L_KNEE, LM.R_KNEE],
    framingHint: lyingHingeFraming,
    preferredOrientation: "side",
    // Knees must stay flexed throughout — rejects squats/deadlifts where knees lock out.
    corroborate: (a, phase) => {
      if (Math.min(a.leftKnee, a.rightKnee) > 130) return false;
      return phase === "down"
        ? Math.min(a.leftHip, a.rightHip) < 130
        : Math.min(a.leftHip, a.rightHip) > 150;
    },
    formChecks: ["Full hip lockout", "Ribs down at top", "Chin tucked"],
  },
  // Glute bridge — same pattern as hip thrust but on the floor (smaller ROM at the top).
  "glute bridge": {
    primaryJoint: "hip",
    downThreshold: 120, upThreshold: 155, dwellMs: 250,
    requiredLandmarks: [LM.L_SHOULDER, LM.R_SHOULDER, LM.L_HIP, LM.R_HIP, LM.L_KNEE, LM.R_KNEE],
    framingHint: lyingHingeFraming,
    preferredOrientation: "side",
    corroborate: (a, phase) => {
      if (Math.min(a.leftKnee, a.rightKnee) > 130) return false;
      return phase === "down"
        ? Math.min(a.leftHip, a.rightHip) < 130
        : Math.min(a.leftHip, a.rightHip) > 145;
    },
    formChecks: ["Squeeze glutes at top", "Avoid arching low back", "Heels planted"],
  },
  // Calf raise — standing, ankle plantarflexes as the athlete rises onto the toes.
  // Ankle angle (knee-ankle-foot_index) is ~90° flat-footed and OPENS toward ~160°+ at
  // the top of the rep, when the foot lines up with the shin's extension.
  // Convention here matches the rest of the configs: "down" = small angle (flat foot,
  // bottom/reset of rep), "up" = large angle (on toes, contracted top of rep).
  "calf raise": {
    primaryJoint: "ankle",
    downThreshold: 100, upThreshold: 140, dwellMs: 200,
    requiredLandmarks: [LM.L_KNEE, LM.R_KNEE, LM.L_ANKLE, LM.R_ANKLE, LM.L_FOOT_INDEX, LM.R_FOOT_INDEX],
    framingHint: calfRaiseFraming,
    preferredOrientation: "side",
    // Knees must stay extended — rejects squats where knee bend dominates the motion.
    // Both ankles should plantarflex roughly together — rejects single-leg shifting.
    corroborate: (a, phase) => {
      if (Math.min(a.leftKnee, a.rightKnee) < 150) return false;
      if (Math.abs(a.leftAnkle - a.rightAnkle) > 25) return false;
      return phase === "up"
        ? Math.min(a.leftAnkle, a.rightAnkle) > 130
        : Math.max(a.leftAnkle, a.rightAnkle) < 110;
    },
    formChecks: ["Full ankle extension", "Pause at the top", "Controlled descent"],
  },
  curl: {
    primaryJoint: "elbow",
    downThreshold: 60, upThreshold: 155, dwellMs: 150,
    requiredLandmarks: [LM.L_SHOULDER, LM.R_SHOULDER, LM.L_ELBOW, LM.R_ELBOW, LM.L_WRIST, LM.R_WRIST],
    framingHint: upperBodyVisible,
    preferredOrientation: "either",
    // Allow single-arm curls — at least one arm has moved through full ROM.
    corroborate: () => true,
    formChecks: ["Upper arm stability", "Wrist position", "Full extension"],
  },
  default: {
    primaryJoint: "knee",
    downThreshold: 100, upThreshold: 160, dwellMs: 200,
    requiredLandmarks: [LM.L_HIP, LM.R_HIP, LM.L_KNEE, LM.R_KNEE],
    framingHint: fullBodyVisible,
    preferredOrientation: "either",
    corroborate: () => true,
    formChecks: ["Range of motion", "Control and tempo", "Proper form"],
  },
};

function getExerciseConfig(exerciseName: string): ExerciseConfig {
  const lower = exerciseName.toLowerCase();
  for (const [key, config] of Object.entries(EXERCISE_CONFIGS)) {
    if (key !== "default" && lower.includes(key)) return config;
  }
  return EXERCISE_CONFIGS.default;
}

function calculateAngle(a: { x: number; y: number }, b: { x: number; y: number }, c: { x: number; y: number }): number {
  const ba = { x: a.x - b.x, y: a.y - b.y };
  const bc = { x: c.x - b.x, y: c.y - b.y };
  const dot = ba.x * bc.x + ba.y * bc.y;
  const magBA = Math.sqrt(ba.x * ba.x + ba.y * ba.y);
  const magBC = Math.sqrt(bc.x * bc.x + bc.y * bc.y);
  if (magBA === 0 || magBC === 0) return 180;
  const cosAngle = Math.max(-1, Math.min(1, dot / (magBA * magBC)));
  return Math.round((Math.acos(cosAngle) * 180) / Math.PI);
}

function getJointAngles(landmarks: Landmark[]): JointAngles {
  const lHip = landmarks[23], rHip = landmarks[24];
  const lKnee = landmarks[25], rKnee = landmarks[26];
  const lAnkle = landmarks[27], rAnkle = landmarks[28];
  const lShoulder = landmarks[11], rShoulder = landmarks[12];
  const lElbow = landmarks[13], rElbow = landmarks[14];
  const lWrist = landmarks[15], rWrist = landmarks[16];
  const lFoot = landmarks[31], rFoot = landmarks[32];
  const nose = landmarks[0];

  return {
    leftKnee: calculateAngle(lHip, lKnee, lAnkle),
    rightKnee: calculateAngle(rHip, rKnee, rAnkle),
    leftHip: calculateAngle(lShoulder, lHip, lKnee),
    rightHip: calculateAngle(rShoulder, rHip, rKnee),
    leftElbow: calculateAngle(lShoulder, lElbow, lWrist),
    rightElbow: calculateAngle(rShoulder, rElbow, rWrist),
    leftShoulder: calculateAngle(lElbow, lShoulder, lHip),
    rightShoulder: calculateAngle(rElbow, rShoulder, rHip),
    // Ankle angle (knee-ankle-foot_index): ~90° flat-footed, opens toward 180° on tiptoes
    // because the foot lines up with the shin's extension during plantarflexion.
    leftAnkle: lFoot ? calculateAngle(lKnee, lAnkle, lFoot) : 90,
    rightAnkle: rFoot ? calculateAngle(rKnee, rAnkle, rFoot) : 90,
    torsoAngle: calculateAngle(nose, { x: (lHip.x + rHip.x) / 2, y: (lHip.y + rHip.y) / 2 }, { x: (lHip.x + rHip.x) / 2, y: 1 }),
  };
}

function getPrimaryAngle(angles: JointAngles, joint: ExerciseConfig["primaryJoint"]): number {
  switch (joint) {
    case "knee": return Math.min(angles.leftKnee, angles.rightKnee);
    case "elbow": return Math.min(angles.leftElbow, angles.rightElbow);
    case "hip": return Math.min(angles.leftHip, angles.rightHip);
    case "shoulder": return Math.min(angles.leftShoulder, angles.rightShoulder);
    case "ankle": return Math.min(angles.leftAnkle, angles.rightAnkle);
  }
}

function drawSkeleton(ctx: CanvasRenderingContext2D, landmarks: Landmark[], width: number, height: number) {
  const connections = [
    [11, 12], [11, 13], [13, 15], [12, 14], [14, 16],
    [11, 23], [12, 24], [23, 24],
    [23, 25], [25, 27], [24, 26], [26, 28],
  ];

  ctx.strokeStyle = "hsl(48, 96%, 50%)";
  ctx.lineWidth = 3;
  ctx.lineCap = "round";

  for (const [i, j] of connections) {
    const a = landmarks[i], b = landmarks[j];
    if (a.visibility > 0.5 && b.visibility > 0.5) {
      ctx.beginPath();
      ctx.moveTo(a.x * width, a.y * height);
      ctx.lineTo(b.x * width, b.y * height);
      ctx.stroke();
    }
  }

  ctx.fillStyle = "hsl(48, 96%, 60%)";
  for (const lm of landmarks) {
    if (lm.visibility > 0.5) {
      ctx.beginPath();
      ctx.arc(lm.x * width, lm.y * height, 5, 0, 2 * Math.PI);
      ctx.fill();
    }
  }
}

function LiveFormCue({ angles, config }: { angles: JointAngles | null; config: ExerciseConfig }) {
  if (!angles) return null;
  const primaryAngle = getPrimaryAngle(angles, config.primaryJoint);
  const isDeep = primaryAngle < config.downThreshold;
  const isLocked = primaryAngle > config.upThreshold;
  const torsoUpright = angles.torsoAngle < 30;

  const cues: { text: string; type: "good" | "warn" | "info" }[] = [];

  if (config.primaryJoint === "knee") {
    if (isDeep) cues.push({ text: "Good depth", type: "good" });
    else if (primaryAngle < config.downThreshold + 20) cues.push({ text: "Go deeper", type: "warn" });
    if (!torsoUpright) cues.push({ text: "Keep chest up", type: "warn" });
  } else if (config.primaryJoint === "elbow") {
    if (isDeep) cues.push({ text: "Full ROM", type: "good" });
    if (isLocked) cues.push({ text: "Lockout", type: "info" });
  } else if (config.primaryJoint === "hip") {
    if (isDeep) cues.push({ text: "Good hinge", type: "good" });
    if (Math.abs(angles.torsoAngle) > 45) cues.push({ text: "Keep back neutral", type: "warn" });
  } else if (config.primaryJoint === "shoulder") {
    // For lateral raise: "locked" = arms reached horizontal, "deep" = arms back at sides.
    if (isLocked) cues.push({ text: "Shoulder height", type: "good" });
    else if (primaryAngle > config.upThreshold - 15) cues.push({ text: "Almost there", type: "info" });
    if (isDeep) cues.push({ text: "Reset", type: "info" });
  } else if (config.primaryJoint === "ankle") {
    // Calf raise: ankle angle OPENS as the athlete rises, so "locked" (large angle) is
    // the contracted top of the rep and "deep" (small angle) is the flat-foot reset.
    if (isLocked) cues.push({ text: "Top of the rep", type: "good" });
    else if (primaryAngle > config.upThreshold - 10) cues.push({ text: "Push higher", type: "warn" });
    if (isDeep) cues.push({ text: "Reset", type: "info" });
  }

  if (cues.length === 0) cues.push({ text: "Keep going", type: "info" });

  return (
    <div className="absolute top-4 left-4 right-4 flex flex-col gap-1.5 z-20 pointer-events-none">
      {cues.map((cue, i) => (
        <div
          key={i}
          className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-2 backdrop-blur-sm ${
            cue.type === "good" ? "bg-emerald-500/80 text-white" :
            cue.type === "warn" ? "bg-amber-500/80 text-white" :
            "bg-white/20 text-white"
          }`}
        >
          {cue.type === "good" ? <CircleCheck className="h-3.5 w-3.5" /> :
           cue.type === "warn" ? <CircleAlert className="h-3.5 w-3.5" /> :
           <Eye className="h-3.5 w-3.5" />}
          {cue.text}
        </div>
      ))}
    </div>
  );
}

interface CameraError {
  title: string;
  message: string;
  hint?: string;
}

function describeMediaError(err: unknown): CameraError {
  if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
    return {
      title: "Camera not available in this browser",
      message:
        "This browser doesn't expose camera access. This usually happens inside in-app browsers like Instagram, TikTok, or Facebook.",
      hint: "Open the menu (•••) and choose 'Open in Safari' or 'Open in Chrome', then try again.",
    };
  }
  if (typeof window !== "undefined" && window.isSecureContext === false) {
    return {
      title: "Camera blocked on insecure pages",
      message: "Browsers only allow camera access on https:// pages.",
      hint: "Open the published https:// URL of the app to use the camera.",
    };
  }
  const e = err as DOMException | null;
  switch (e?.name) {
    case "NotAllowedError":
    case "PermissionDeniedError":
    case "SecurityError":
      return {
        title: "Camera permission denied",
        message: "You blocked camera access for this site.",
        hint: "Allow camera in your browser's site settings, then tap Open Camera again.",
      };
    case "NotFoundError":
    case "DevicesNotFoundError":
    case "OverconstrainedError":
    case "ConstraintNotSatisfiedError":
      return {
        title: "No usable camera found",
        message: "We couldn't find a front-facing camera on this device.",
      };
    case "NotReadableError":
    case "TrackStartError":
      return {
        title: "Camera is busy",
        message: "Another app is already using the camera.",
        hint: "Close other camera apps (FaceTime, Zoom, etc.) and try again.",
      };
    case "AbortError":
      return {
        title: "Camera start was interrupted",
        message: "The browser cancelled the camera before it started.",
        hint: "Tap Open Camera to try again.",
      };
    default:
      return {
        title: "Camera failed to start",
        message: e?.message || "Unknown error opening the camera.",
      };
  }
}

// ---------- Voice cues (Web Speech API) ---------------------------------------------------------

const VOICE_MUTED_KEY = "voltVideoCoachMuted";

type CuePriority = "low" | "high";
type CueKind = "repCount" | "countdown" | "completion" | "aiTip";

const CUE_STORAGE_KEYS: Record<CueKind, string> = {
  repCount: "voltVideoCoach.repCounts",
  countdown: "voltVideoCoach.countdown",
  completion: "voltVideoCoach.completion",
  aiTip: "voltVideoCoach.aiTip",
};

function readCueFlag(kind: CueKind): boolean {
  if (typeof window === "undefined") return true;
  const v = localStorage.getItem(CUE_STORAGE_KEYS[kind]);
  // Default to enabled when never set.
  return v === null ? true : v === "1";
}

function useVoice() {
  const supported = typeof window !== "undefined" && "speechSynthesis" in window;
  const [muted, setMutedState] = useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    return localStorage.getItem(VOICE_MUTED_KEY) === "1";
  });
  const [cueEnabled, setCueEnabledState] = useState<Record<CueKind, boolean>>(() => ({
    repCount: readCueFlag("repCount"),
    countdown: readCueFlag("countdown"),
    completion: readCueFlag("completion"),
    aiTip: readCueFlag("aiTip"),
  }));
  const lastSpokenRef = useRef<{ text: string; at: number }>({ text: "", at: 0 });

  const setMuted = useCallback((v: boolean) => {
    setMutedState(v);
    try { localStorage.setItem(VOICE_MUTED_KEY, v ? "1" : "0"); } catch {}
    if (v && supported) {
      window.speechSynthesis.cancel();
    } else if (!v && supported) {
      // User just unmuted — this click is a fresh user gesture, prime synthesis.
      try {
        const u = new SpeechSynthesisUtterance("");
        u.volume = 0;
        window.speechSynthesis.speak(u);
      } catch {}
    }
  }, [supported]);

  const setCueEnabled = useCallback((kind: CueKind, enabled: boolean) => {
    setCueEnabledState(prev => ({ ...prev, [kind]: enabled }));
    try { localStorage.setItem(CUE_STORAGE_KEYS[kind], enabled ? "1" : "0"); } catch {}
    if (!enabled && supported) {
      window.speechSynthesis.cancel();
    }
  }, [supported]);

  // Must be called from a user-gesture handler (iOS Safari requirement) so subsequent
  // synthesis calls are allowed without a fresh gesture.
  const init = useCallback(() => {
    if (!supported || muted) return;
    try {
      const u = new SpeechSynthesisUtterance("");
      u.volume = 0;
      window.speechSynthesis.speak(u);
    } catch {}
  }, [supported, muted]);

  const speak = useCallback((text: string, priority: CuePriority = "low", kind?: CueKind) => {
    if (!supported || muted || !text) return;
    if (kind && !cueEnabled[kind]) return;
    const now = Date.now();
    // Debounce identical low-priority cues (e.g. rep counts) within 300ms.
    if (priority === "low" && lastSpokenRef.current.text === text && now - lastSpokenRef.current.at < 300) return;
    try {
      if (priority === "high") window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.rate = 1.05;
      u.pitch = 1.0;
      u.volume = 1.0;
      window.speechSynthesis.speak(u);
      lastSpokenRef.current = { text, at: now };
    } catch {}
  }, [supported, muted, cueEnabled]);

  return { supported, muted, setMuted, init, speak, cueEnabled, setCueEnabled };
}

// ---------- Guided-mode types ------------------------------------------------------------------

interface GuidedExerciseStep {
  programExercise: ProgramExercise;
  exercise: Exercise;
  // Sets that have already been logged for this exercise on the current workoutLog.
  completedSets: number;
  targetSets: number;
  targetReps: number;
}

function parseTargetReps(reps: string): number {
  // "10", "8-10", "6-8" — pick the upper bound so the user gets the spoken cue at the *target*.
  const matches = reps.match(/\d+/g);
  if (!matches || matches.length === 0) return 10;
  return Math.max(...matches.map(n => parseInt(n, 10)));
}

// ===============================================================================================

export default function VideoCoach() {
  const { toast } = useToast();
  const [, setLocation] = useLocation();
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const poseLandmarkerRef = useRef<any>(null);
  const animFrameRef = useRef<number>(0);
  const lastFrameTimeRef = useRef<number>(0);
  const pendingStreamRef = useRef<MediaStream | null>(null);

  const [cameraActive, setCameraActive] = useState(false);
  const [cameraReady, setCameraReady] = useState(false);
  const [cameraStarting, setCameraStarting] = useState(false);
  const [cameraError, setCameraError] = useState<CameraError | null>(null);
  const [poseReady, setPoseReady] = useState(false);
  const [loadingPose, setLoadingPose] = useState(false);

  // Parse query params once.
  const params = useMemo(() => {
    if (typeof window === "undefined") return new URLSearchParams();
    return new URLSearchParams(window.location.search);
  }, []);
  // Guided mode requires the full context — query flag alone isn't enough.
  // Without a workoutLogId AND a programWorkoutId we cannot fetch the
  // program steps or persist set logs, so fall back to standalone UX
  // rather than entering a partial guided state.
  const guidedWorkoutLogId = params.get("workoutLogId") ? Number(params.get("workoutLogId")) : null;
  const guidedProgramWorkoutId = params.get("programWorkoutId") ? Number(params.get("programWorkoutId")) : null;
  const guidedMode = params.get("guided") === "1"
    && Number.isFinite(guidedWorkoutLogId)
    && (guidedWorkoutLogId ?? 0) > 0
    && Number.isFinite(guidedProgramWorkoutId)
    && (guidedProgramWorkoutId ?? 0) > 0;
  const initialExercise = params.get("exercise") || "Barbell Squat";

  const [selectedExercise, setSelectedExercise] = useState<string>(initialExercise);

  // Audio cue engine — resolves merged catalog for the active exercise.
  // Legacy useVoice() still drives rep counts; engine handles AI lines.
  const cueContextKeys = useMemo(
    () => exerciseContextKeys(selectedExercise),
    [selectedExercise],
  );
  const cues = useVoiceCues({ contextKeys: cueContextKeys });
  const [isTracking, setIsTracking] = useState(false);
  const [repCount, setRepCount] = useState(0);
  const [setCount, setSetCount] = useState(0);
  const [completedSets, setCompletedSets] = useState<{ reps: number }[]>([]);
  const completedSetsByPeRef = useRef<Map<number, { reps: number; weight: number }[]>>(new Map());
  const [currentPhase, setCurrentPhase] = useState<"up" | "down" | "neutral">("neutral");
  const [currentAngles, setCurrentAngles] = useState<JointAngles | null>(null);
  const [framingHint, setFramingHint] = useState<string | null>(null);
  const [formFeedback, setFormFeedback] = useState<FormFeedback | null>(null);
  const [analyzingForm, setAnalyzingForm] = useState(false);
  const [showResults, setShowResults] = useState(false);

  // Guided-mode state (set after fetching the program workout's exercises + existing logs).
  const [guidedSteps, setGuidedSteps] = useState<GuidedExerciseStep[] | null>(null);
  const [guidedIndex, setGuidedIndex] = useState(0);
  const [guidedSetsDoneThisStep, setGuidedSetsDoneThisStep] = useState(0);
  const [restCountdown, setRestCountdown] = useState<number>(0);
  const restIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Refs the rAF loop reads each frame.
  const phaseRef = useRef<"up" | "down" | "neutral">("neutral");
  // Task #300 — Vision doming detector + camera bar-speed estimator,
  // lazy-init on first frame.
  const domingDetectorRef = useRef<import("@/lib/doming-detection").DomingDetector | null>(null);
  const lastDomingPostRef = useRef<number>(0);
  const barSpeedEstimatorRef = useRef<import("@/lib/bar-speed").BarSpeedEstimator | null>(null);
  const repCountRef = useRef(0);
  const dwellStartRef = useRef<number>(0);
  const trackingRef = useRef(false);
  const targetRepsRef = useRef<number>(0);
  const finishCalledRef = useRef(false);

  useEffect(() => { trackingRef.current = isTracking; }, [isTracking]);

  const voice = useVoice();
  const voiceRef = useRef(voice);
  useEffect(() => { voiceRef.current = voice; }, [voice]);

  // Mirror server-backed cueVoicePrefs into legacy useVoice() state so
  // mute + per-kind toggles stay consistent across both UIs.
  useEffect(() => {
    if (!cues.prefs) return;
    const p = cues.prefs;
    if (voice.muted !== !p.enabled) voice.setMuted(!p.enabled);
    if (voice.cueEnabled.repCount !== p.repCountsEnabled) voice.setCueEnabled("repCount", p.repCountsEnabled);
    if (voice.cueEnabled.countdown !== p.countdownEnabled) voice.setCueEnabled("countdown", p.countdownEnabled);
    if (voice.cueEnabled.completion !== p.aiTipEnabled) voice.setCueEnabled("completion", p.aiTipEnabled);
    if (voice.cueEnabled.aiTip !== p.aiTipEnabled) voice.setCueEnabled("aiTip", p.aiTipEnabled);
  }, [cues.prefs, voice]);

  const cuesRef = useRef(cues);
  useEffect(() => { cuesRef.current = cues; }, [cues]);

  // Task #421 — Tactical audio bus + scheduler. Active whenever the
  // camera/coach screen is mounted; the hook itself reads cueVoicePrefs
  // and no-ops when tacticalAudioEnabled is false.
  useTacticalAudio({ cues, active: true });
  // Last-rep velocity captured by the bar speed estimator. Recorded
  // every time the estimator detects a rep so the rep-counter can attach
  // a fresh velocity to its tactical event without a re-detect.
  const latestVelocityRef = useRef<{ velocityMps: number; t: number } | null>(null);
  // Per-set velocity samples — drained into the set-summary event.
  const setVelocitiesRef = useRef<number[]>([]);
  // Faults observed during the current set, in order of severity.
  const setFaultsRef = useRef<string[]>([]);
  // Monotonic set id — bumped on each startTracking. Async callbacks
  // (AI form analysis) compare against the live id before recording a
  // fault so a late-arriving response can't leak into the next set's
  // post-set summary.
  const setIdRef = useRef(0);
  // Lowest primary-joint angle observed during the current down phase
  // — used at rep completion to decide whether the rep was deep enough.
  const repMinAngleRef = useRef<number>(Number.POSITIVE_INFINITY);
  // Worst (max abs) torso lean observed during the current rep — drives
  // the "Keep chest up / back neutral" tactical warning.
  const repMaxTorsoLeanRef = useRef<number>(0);

  const { data: exercises } = useQuery<Exercise[]>({ queryKey: ["/api/exercises"] });
  // Task #300 — scope vision doming detection to postpartum Phase 2 only.
  // Other pathways must not pay false-positive cost; outside Phase 2 the
  // detector remains uninstantiated and ingest() is never called.
  const { data: stateMachineSnapshot } = useQuery<{
    pathway: string | null;
    activeSubProgramKey: string | null;
  }>({ queryKey: ["/api/state-machine/me"] });
  const domingDetectionEnabled = stateMachineSnapshot?.pathway === "postpartum"
    && stateMachineSnapshot?.activeSubProgramKey === "pp.phase2";

  const { data: videoCoachUsage } = useQuery<{
    tier: string;
    limit: number;
    used: number;
    remaining: number;
    resetsAt: string;
  }>({ queryKey: ["/api/video-coach/usage"] });
  const dailyLimitReached = !!videoCoachUsage && videoCoachUsage.remaining <= 0;

  // ----- Guided mode bootstrap ------------------------------------------------------------------

  const { data: guidedProgramExercises } = useQuery<ProgramExercise[]>({
    queryKey: ["/api/program-workouts", guidedProgramWorkoutId, "exercises"],
    enabled: guidedMode && !!guidedProgramWorkoutId,
  });

  const { data: existingSetLogs } = useQuery<SetLog[]>({
    queryKey: ["/api/workout-logs", guidedWorkoutLogId, "sets"],
    enabled: guidedMode && !!guidedWorkoutLogId,
  });

  const { data: activeUserProgram } = useQuery<UserProgram | null>({
    queryKey: ["/api/active-program"],
    enabled: guidedMode,
  });

  const guidedProgramId = activeUserProgram?.programId;
  const { data: guidedProgram } = useQuery<Program>({
    queryKey: ["/api/programs", guidedProgramId],
    enabled: guidedMode && !!guidedProgramId,
  });

  // Map of programExerciseId -> last known weight, seeded from prior set logs
  // so the first guided set carries forward the user's most recent load and
  // we never persist a misleading weight: 0.
  const lastWeightByPeRef = useRef<Map<number, number>>(new Map());
  useEffect(() => {
    if (!existingSetLogs) return;
    const m = lastWeightByPeRef.current;
    const sorted = [...existingSetLogs].sort((a, b) => a.setNumber - b.setNumber);
    for (const s of sorted) {
      if (typeof s.weight === "number" && s.weight > 0) {
        m.set(s.programExerciseId, s.weight);
      }
    }
  }, [existingSetLogs]);

  // When this guided session started — used for the workout-log duration on
  // finalize, mirroring workout.tsx's startTime semantics.
  const guidedStartTimeRef = useRef<number>(Date.now());

  useEffect(() => {
    if (!guidedMode || !guidedProgramExercises || !existingSetLogs || !exercises) return;
    const exerciseById = new Map(exercises.map(e => [e.id, e]));
    const sorted = [...guidedProgramExercises].sort((a, b) => a.orderIndex - b.orderIndex);
    const steps: GuidedExerciseStep[] = sorted
      .map(pe => {
        const ex = exerciseById.get(pe.exerciseId);
        if (!ex) return null;
        const done = existingSetLogs.filter(s => s.programExerciseId === pe.id && s.completed).length;
        return {
          programExercise: pe,
          exercise: ex,
          completedSets: done,
          targetSets: pe.sets,
          targetReps: parseTargetReps(pe.reps),
        };
      })
      .filter((s): s is GuidedExerciseStep => s !== null);
    setGuidedSteps(steps);
    // Jump to first step that still has sets remaining.
    const startIdx = steps.findIndex(s => s.completedSets < s.targetSets);
    const idx = startIdx === -1 ? steps.length - 1 : startIdx;
    setGuidedIndex(idx);
    if (steps[idx]) {
      setSelectedExercise(steps[idx].exercise.name);
      setGuidedSetsDoneThisStep(steps[idx].completedSets);
      targetRepsRef.current = steps[idx].targetReps;
    }
  }, [guidedMode, guidedProgramExercises, existingSetLogs, exercises]);

  const currentGuidedStep = guidedMode && guidedSteps ? guidedSteps[guidedIndex] : null;

  useEffect(() => {
    if (currentGuidedStep) {
      targetRepsRef.current = currentGuidedStep.targetReps;
      setSelectedExercise(currentGuidedStep.exercise.name);
    } else if (!guidedMode) {
      targetRepsRef.current = 0;
    }
  }, [currentGuidedStep, guidedMode]);

  const exerciseConfig = getExerciseConfig(selectedExercise);

  // ----- Mutations -----------------------------------------------------------------------------

  const formAnalysisMutation = useMutation({
    mutationFn: async (data: { exercise: string; reps: number; frameData: string }) => {
      // Snapshot the current set id; the response handler compares
      // against the live ref to ignore stale results from a prior set.
      const requestSetId = setIdRef.current;
      const res = await apiRequest("POST", "/api/video-coach/analyze", data);
      const json = await res.json();
      return { ...json, requestSetId } as FormFeedback & { requestSetId: number };
    },
    onSuccess: (data: FormFeedback & { requestSetId: number }) => {
      setFormFeedback(data);
      setAnalyzingForm(false);
      setShowResults(true);
      queryClient.invalidateQueries({ queryKey: ["/api/video-coach/usage"] });
      if (data.tips && data.tips[0]) {
        // Task #421 — Fan the AI form tip into the tactical bus too so
        // hands-free listeners hear it (severity "warn" — preempts rep
        // counts and velocity callouts but not "stop"-level safety
        // cues like doming). The legacy speak() path below still runs
        // for the on-screen voice queue.
        const lowConfidence = typeof data.score === "number" && data.score < 5;
        const worstFault = data.tips[0]
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "-")
          .slice(0, 40);
        emitTacticalEvent({
          kind: "form-fault",
          fault: worstFault || "form",
          message: data.tips[0],
          severity: lowConfidence ? "stop" : "warn",
          occurredAt: performance.now(),
        });
        // Only fold the fault into the set summary if we're still on
        // the same set the analysis was requested for — guards against
        // a late response leaking into the next set's summary.
        if (data.requestSetId === setIdRef.current) {
          setFaultsRef.current.push(worstFault || "form");
        }
      }
      if (data.tips && data.tips[0]) {
        // Task #421 — When tactical audio is on we already emitted a
        // form-fault event above, so skip the legacy form-reminder cue
        // and AI-tip speak() to avoid hearing the same coaching line
        // twice. Otherwise: speak the top AI tip once via the legacy
        // voice queue (carve-out: existing speak() path is preserved).
        // When the resolved cue library has a curated form-reminder
        // line for this exercise (coach- or user-authored — `source !==
        // "system"` since seed ships zero defaults for form-reminder),
        // fire it through the cue engine first so curated language
        // wins; then queue the AI tip with `preempt: false` so it
        // falls in line behind it.
        if (!cuesRef.current.prefs?.tacticalAudioEnabled) {
          const formCue = cuesRef.current.peek("form-reminder");
          if (formCue && formCue.source !== "system") {
            cuesRef.current.play("form-reminder", { preempt: false }).catch(() => {});
          }
          voiceRef.current.speak(data.tips[0], "high", "aiTip");
        }
      }
    },
    onError: async (err: any) => {
      setAnalyzingForm(false);
      // apiRequest rejects with `${status}: ${body}`. Parse the body so we can
      // detect the structured `dailyLimitReached` payload and surface a
      // friendly message instead of message-sniffing.
      const raw = String(err?.message || "");
      const colonIdx = raw.indexOf(":");
      const bodyStr = colonIdx >= 0 ? raw.slice(colonIdx + 1).trim() : raw;
      let parsed: any = null;
      try { parsed = JSON.parse(bodyStr); } catch {}
      if (parsed?.dailyLimitReached) {
        queryClient.invalidateQueries({ queryKey: ["/api/video-coach/usage"] });
        toast({
          title: "Daily limit reached",
          description: parsed.message || "You've used all your AI form checks for today. Resets at midnight UTC.",
          variant: "destructive",
        });
        return;
      }
      toast({ title: "Analysis failed", description: "Could not analyze form. Try again.", variant: "destructive" });
    },
  });

  const setLogMutation = useMutation({
    mutationFn: async (data: {
      workoutLogId: number;
      programExerciseId: number;
      exerciseId: number;
      setNumber: number;
      weight: number;
      reps: number;
      rpe: number;
      completed: boolean;
    }) => {
      const res = await apiRequest("POST", "/api/set-logs", data);
      return res.json();
    },
    onSuccess: () => {
      if (guidedWorkoutLogId) {
        queryClient.invalidateQueries({ queryKey: ["/api/workout-logs", guidedWorkoutLogId, "sets"] });
      }
    },
  });

  // ----- Pose / camera lifecycle ----------------------------------------------------------------

  const initPoseLandmarker = useCallback(async () => {
    setLoadingPose(true);
    try {
      const { PoseLandmarker, FilesetResolver } = await import("@mediapipe/tasks-vision");
      const vision = await FilesetResolver.forVisionTasks(
        "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@latest/wasm"
      );
      let landmarker;
      try {
        landmarker = await PoseLandmarker.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath: "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task",
            delegate: "GPU",
          },
          runningMode: "VIDEO",
          numPoses: 1,
          minPoseDetectionConfidence: 0.5,
          minTrackingConfidence: 0.5,
        });
      } catch {
        landmarker = await PoseLandmarker.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath: "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task",
            delegate: "CPU",
          },
          runningMode: "VIDEO",
          numPoses: 1,
          minPoseDetectionConfidence: 0.5,
          minTrackingConfidence: 0.5,
        });
      }
      poseLandmarkerRef.current = landmarker;
      setPoseReady(true);
    } catch (err) {
      console.error("MediaPipe init failed:", err);
      toast({ title: "Pose detection unavailable", description: "Your browser may not support this feature.", variant: "destructive" });
    }
    setLoadingPose(false);
  }, [toast]);

  const startCamera = useCallback(async () => {
    // User gesture — warm up speech synthesis FIRST, before any await, so iOS Safari
    // doesn't drop the gesture context after the camera permission prompt.
    voiceRef.current.init();
    setCameraError(null);
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      setCameraError(describeMediaError(null));
      return;
    }
    setCameraStarting(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } },
        audio: false,
      });
      pendingStreamRef.current = stream;
      setCameraActive(true);
      if (!poseLandmarkerRef.current) {
        initPoseLandmarker();
      }
    } catch (err) {
      setCameraStarting(false);
      setCameraError(describeMediaError(err));
    }
  }, [initPoseLandmarker]);

  const stopCamera = useCallback(() => {
    if (videoRef.current?.srcObject) {
      const stream = videoRef.current.srcObject as MediaStream;
      stream.getTracks().forEach(t => t.stop());
      videoRef.current.srcObject = null;
    }
    if (pendingStreamRef.current) {
      pendingStreamRef.current.getTracks().forEach(t => t.stop());
      pendingStreamRef.current = null;
    }
    if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
    if (restIntervalRef.current) { clearInterval(restIntervalRef.current); restIntervalRef.current = null; }
    setCameraActive(false);
    setCameraReady(false);
    setCameraStarting(false);
    setIsTracking(false);
  }, []);

  useEffect(() => {
    if (!cameraActive) return;
    const stream = pendingStreamRef.current;
    const video = videoRef.current;
    if (!stream || !video) return;

    video.srcObject = stream;
    video.muted = true;
    video.playsInline = true;
    (video as any).webkitPlaysInline = true;
    pendingStreamRef.current = null;

    let cancelled = false;
    const attemptPlay = async () => {
      try {
        await video.play();
        if (!cancelled) {
          setCameraReady(true);
          setCameraStarting(false);
          // Curated setup line — engine debounces if camera reattaches.
          cuesRef.current.play("setup", { preempt: false }).catch(() => {});
        }
      } catch (err: any) {
        if (cancelled) return;
        setCameraStarting(false);
        setCameraError({
          title: "Video preview failed to start",
          message: err?.message || "The browser refused to play the camera preview.",
          hint: "Tap Open Camera again. On iOS, make sure 'Camera' is allowed in Settings → Safari.",
        });
        if (videoRef.current?.srcObject) {
          (videoRef.current.srcObject as MediaStream).getTracks().forEach(t => t.stop());
          videoRef.current.srcObject = null;
        }
        pendingStreamRef.current = null;
        setCameraActive(false);
      }
    };

    if (video.readyState >= 2) {
      attemptPlay();
    } else {
      const handler = () => attemptPlay();
      video.addEventListener("loadeddata", handler, { once: true });
      return () => {
        cancelled = true;
        video.removeEventListener("loadeddata", handler);
      };
    }
    return () => {
      cancelled = true;
    };
  }, [cameraActive]);

  // ----- Detection loop with per-exercise validators --------------------------------------------

  const handleRepIncrement = useCallback((newCount: number) => {
    const target = targetRepsRef.current;
    const v = voiceRef.current;
    const cuesEngine = cuesRef.current;
    // Route every spoken rep/final-rep line through the resolved cue
    // library so curated content (system seed, coach overrides, or user
    // overrides) drives output uniformly. The legacy `voice.speak()`
    // plumbing is preserved as the fallback path for two cases only:
    // (a) `peek()` returns no cue at all for this trigger (no catalog
    // match), or (b) `play()` rejects at runtime. The cue engine
    // already does AI→browser-TTS fallback internally on fetch
    // failure, so case (b) is rare. This honors the spec carve-out
    // (existing speak/queue plumbing untouched) while making the cue
    // library the source of truth, matching task Step 4.
    const playRep = (vars: Record<string, string | number>, legacyText: string, kind: "low" | "high" = "low", channel: "repCount" | "countdown" = "repCount") => {
      const cue = cuesEngine.peek("rep");
      if (cue) {
        cuesEngine.play("rep", { preempt: false, vars }).catch(() => {
          v.speak(legacyText, kind === "high" ? "high" : "low", channel);
        });
      } else {
        v.speak(legacyText, kind === "high" ? "high" : "low", channel);
      }
    };
    const playFinalRep = (n: number, legacyText: string) => {
      const cue = cuesEngine.peek("final-rep");
      if (cue) {
        cuesEngine.play("final-rep", { preempt: false, vars: { n } }).catch(() => {
          v.speak(legacyText, "high", "countdown");
        });
      } else {
        v.speak(legacyText, "high", "countdown");
      }
    };
    // Task #421 — When tactical audio is on, the tactical scheduler is
    // the single source of in-set rep-count speech. Suppress the legacy
    // cue-engine `rep` trigger (and its voice.speak fallback) here so
    // the user doesn't hear the same number twice. Countdowns
    // ("three more", "last one") stay on the legacy path because they
    // live on the countdown channel, which tactical audio does not own.
    const tacticalSuppressesRepCount = !!cuesEngine.prefs?.tacticalAudioEnabled;
    if (target > 0) {
      const remaining = target - newCount;
      if (remaining === 3) playFinalRep(3, "Three more");
      else if (remaining === 2) playFinalRep(2, "Two more, push through");
      else if (remaining === 1) playFinalRep(1, "Last one, finish strong");
      else if (remaining < 0) {
        // already past target — finishSet will fire below
      } else if (!tacticalSuppressesRepCount) {
        playRep({ n: newCount }, String(newCount));
      }
    } else if (!tacticalSuppressesRepCount) {
      playRep({ n: newCount }, String(newCount));
    }

    // Task #421 — Emit a rep-complete tactical event with the most recent
    // bar-speed sample (if it's fresh — within ~1.2s of this rep call).
    const latest = latestVelocityRef.current;
    const fresh = latest && (performance.now() - latest.t) < 1200 ? latest : null;
    if (fresh) setVelocitiesRef.current.push(fresh.velocityMps);
    emitTacticalEvent({
      kind: "rep-complete",
      repNumber: newCount,
      velocityMps: fresh?.velocityMps,
      occurredAt: performance.now(),
    });

    if (target > 0 && newCount >= target && !finishCalledRef.current) {
      finishCalledRef.current = true;
      // Stop the rep loop immediately so no more reps can be counted in the
      // 250ms before finishSet runs.
      trackingRef.current = false;
      setIsTracking(false);
      // Defer so the final spoken cue ("Last one, finish strong") is queued first.
      setTimeout(() => { finishSetRef.current?.(); }, 250);
    }
  }, []);

  const detectPose = useCallback(() => {
    if (!poseLandmarkerRef.current || !videoRef.current) return;
    const video = videoRef.current;
    if (video.readyState < 2) {
      animFrameRef.current = requestAnimationFrame(detectPose);
      return;
    }

    const now = performance.now();
    if (now - lastFrameTimeRef.current < 33) {
      animFrameRef.current = requestAnimationFrame(detectPose);
      return;
    }
    lastFrameTimeRef.current = now;

    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (canvas && ctx) {
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    }

    try {
      const result = poseLandmarkerRef.current.detectForVideo(video, now);
      if (result?.landmarks && result.landmarks.length > 0 && Array.isArray(result.landmarks[0])) {
        const lm = result.landmarks[0] as Landmark[];
        const mirroredLm = lm.map(pt => ({ ...pt, x: 1 - pt.x }));
        if (canvas && ctx) {
          drawSkeleton(ctx, mirroredLm, canvas.width, canvas.height);
        }
        const angles = getJointAngles(mirroredLm);
        setCurrentAngles(angles);

        // Task #300 — Vision doming detection. Lazy-init the detector and
        // ingest every frame; on a positive detection, dedupe to one POST
        // per 30 s and tag source:"vision" so the coach feed can tell
        // self-reports apart from camera-detected events.
        // Doming inference only runs while the athlete is actively
        // tracking a lift (trackingRef.current). Outside an active set
        // we skip the per-frame ingest to avoid false positives during
        // setup/transition movements.
        if (domingDetectionEnabled && trackingRef.current && !domingDetectorRef.current) {
          import("@/lib/doming-detection").then(m => {
            if (!domingDetectorRef.current) {
              domingDetectorRef.current = new m.DomingDetector();
            }
          }).catch(() => {});
        }
        const detector = (domingDetectionEnabled && trackingRef.current) ? domingDetectorRef.current : null;
        if (detector) {
          const det = detector.ingest(mirroredLm as unknown as import("@/lib/pose-engine").Landmarks33);
          if (det.detected && now - lastDomingPostRef.current > 30_000) {
            lastDomingPostRef.current = now;
            // Task #300 — instant regression: consume the server's
            // regression payload, surface it to the athlete, and (in
            // guided mode) advance past the current exercise so the next
            // step's setup uses the safer variation.
            fetch("/api/postpartum/doming-flag", {
              method: "POST",
              credentials: "include",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                exerciseName: selectedExercise,
                source: "vision",
                notes: `auto-detected curvature=${det.curvatureNorm.toFixed(3)}`,
              }),
            })
              .then(r => r.ok ? r.json() : null)
              .then((data: { regression?: { name: string; rationale: string } | null } | null) => {
                if (!data) return;
                if (data.regression) {
                  emitTacticalEvent({
                    kind: "form-fault",
                    fault: "doming",
                    message: `Stop — doming detected. Switching to ${data.regression.name}.`,
                    severity: "stop",
                    occurredAt: performance.now(),
                  });
                  setFaultsRef.current.push("doming");
                  toast({
                    title: "Doming detected — regressing",
                    description: `Switching to ${data.regression.name}. ${data.regression.rationale}`,
                    variant: "destructive",
                  });
                  if (guidedMode && currentGuidedStep) {
                    setIsTracking(false);
                    trackingRef.current = false;
                    setGuidedIndex(i => Math.min(i + 1, (guidedSteps?.length ?? 1) - 1));
                  }
                } else {
                  emitTacticalEvent({
                    kind: "form-fault",
                    fault: "doming",
                    message: "Stop. Doming detected. Brace and reset before the next rep.",
                    severity: "stop",
                    occurredAt: performance.now(),
                  });
                  setFaultsRef.current.push("doming");
                  toast({
                    title: "Doming detected",
                    description: "Stop the current set and rest. Re-cue your brace before the next attempt.",
                    variant: "destructive",
                  });
                }
              })
              .catch(() => {});
          }
        }

        // Task #300 — Camera bar-speed estimator. Runs only during a
        // guided VBT step where we have a programExerciseId + weight to
        // attach to the sample.
        if (!barSpeedEstimatorRef.current) {
          import("@/lib/bar-speed").then(m => {
            if (!barSpeedEstimatorRef.current) {
              barSpeedEstimatorRef.current = new m.BarSpeedEstimator();
            }
          }).catch(() => {});
        }
        const estimator = barSpeedEstimatorRef.current;
        // Task #421 — Run the camera bar-speed estimator whenever a set
        // is being tracked AND tactical-audio velocity callouts are
        // enabled, so per-rep velocity flows even outside VBT-guided
        // mode. The expensive POST /api/workout/vbt/sample only fires
        // in the original VBT-guided branch below.
        // Run the estimator whenever tactical audio is enabled — even
        // when per-rep velocity callouts are off — so the post-set
        // summary can still report average velocity.
        const tacticalVelocityActive =
          trackingRef.current && !!cuesRef.current.prefs?.tacticalAudioEnabled;
        if (estimator && (tacticalVelocityActive || (currentGuidedStep && currentGuidedStep.programExercise.progressionMode === "vbt"))) {
          const rep = estimator.ingest(
            mirroredLm as unknown as import("@/lib/pose-engine").Landmarks33,
            now,
          );
          if (rep) {
            // Always update the latest-velocity ref so handleRepIncrement
            // can attach a fresh number to its tactical event.
            latestVelocityRef.current = { velocityMps: rep.meanConcentricVelocityMps, t: now };
          }
          if (rep && currentGuidedStep && currentGuidedStep.programExercise.progressionMode === "vbt") {
            const weightLb = parseFloat(String((currentGuidedStep.programExercise as any).weight ?? "0"));
            if (Number.isFinite(weightLb) && weightLb > 0) {
              fetch("/api/workout/vbt/sample", {
                method: "POST",
                credentials: "include",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  programExerciseId: currentGuidedStep.programExercise.id,
                  weightLb,
                  velocityMps: rep.meanConcentricVelocityMps,
                  workoutLogId: guidedWorkoutLogId ?? null,
                }),
              })
                .then(r => r.ok ? r.json() : null)
                .then((data: { drop?: { level: "stop" | "watch" | null; dropPct: number; recommendation: string } | null } | null) => {
                  // Task #300 — Camera-path VBT auto-stop. Same contract
                  // as the BLE path in workout.tsx: on level==="stop" we
                  // halt rep tracking and toast the athlete.
                  if (data?.drop?.level === "stop") {
                    toast({
                      title: "VBT auto-stop",
                      description: `Velocity dropped ${data.drop.dropPct.toFixed(1)}% — set terminated. ${data.drop.recommendation}`,
                      variant: "destructive",
                    });
                    setIsTracking(false);
                    trackingRef.current = false;
                  } else if (data?.drop?.level === "watch") {
                    toast({
                      title: "Bar speed warning",
                      description: `${data.drop.dropPct.toFixed(1)}% velocity drop — fatigue creeping in.`,
                    });
                  }
                })
                .catch(() => {});
            }
          }
        }

        if (trackingRef.current) {
          const config = getExerciseConfig(selectedExercise);

          // (a) visibility gate.
          const visOk = allVisible(mirroredLm, config.requiredLandmarks);
          // (b) framing/orientation gate.
          const hint = visOk ? getFramingHint(mirroredLm, config) : "Step into frame";
          setFramingHint(hint);

          if (!visOk || hint) {
            // Pause counting; reset dwell timer so we don't count a transition that started off-frame.
            dwellStartRef.current = 0;
            animFrameRef.current = requestAnimationFrame(detectPose);
            return;
          }

          const primaryAngle = getPrimaryAngle(angles, config.primaryJoint);
          const prevPhase = phaseRef.current;

          const inDown = primaryAngle < config.downThreshold && config.corroborate(angles, "down");
          const inUp = primaryAngle > config.upThreshold && config.corroborate(angles, "up");

          // Task #421 — Track per-rep extremes so we can fire real-time
          // form-fault events at rep completion (knees/depth/back).
          if (phaseRef.current === "down" || inDown) {
            if (primaryAngle < repMinAngleRef.current) repMinAngleRef.current = primaryAngle;
            const lean = Math.abs(angles.torsoAngle);
            if (lean > repMaxTorsoLeanRef.current) repMaxTorsoLeanRef.current = lean;
          }

          if (inDown) {
            if (prevPhase !== "down") {
              if (dwellStartRef.current === 0) dwellStartRef.current = now;
              if (now - dwellStartRef.current >= config.dwellMs) {
                phaseRef.current = "down";
                dwellStartRef.current = 0;
                // Fresh down phase — reset the per-rep extreme trackers.
                repMinAngleRef.current = primaryAngle;
                repMaxTorsoLeanRef.current = Math.abs(angles.torsoAngle);
              }
            }
          } else if (inUp) {
            if (prevPhase === "down") {
              if (dwellStartRef.current === 0) dwellStartRef.current = now;
              if (now - dwellStartRef.current >= config.dwellMs) {
                repCountRef.current += 1;
                const newCount = repCountRef.current;
                setRepCount(newCount);
                phaseRef.current = "up";
                dwellStartRef.current = 0;

                // Task #421 — Synchronous in-set form-fault detection.
                // Mirrors the rules in LiveFormCue but fires once per
                // rep at the top, so the cue describes the rep that
                // just finished. Each warn becomes a tactical event
                // (severity "warn") and is recorded into setFaultsRef
                // for the post-set summary.
                if (cuesRef.current.prefs?.tacticalAudioEnabled
                    && cuesRef.current.prefs?.formRemindersEnabled) {
                  const minAngle = repMinAngleRef.current;
                  const worstLean = repMaxTorsoLeanRef.current;
                  const faults: { fault: string; message: string }[] = [];
                  if (config.primaryJoint === "knee") {
                    if (minAngle > config.downThreshold && minAngle < config.downThreshold + 20) {
                      faults.push({ fault: "depth", message: "Go deeper next rep" });
                    }
                    if (worstLean > 30) {
                      faults.push({ fault: "chest", message: "Chest up" });
                    }
                  } else if (config.primaryJoint === "hip") {
                    if (worstLean > 45) {
                      faults.push({ fault: "back-neutral", message: "Back neutral" });
                    }
                  } else if (config.primaryJoint === "elbow") {
                    if (minAngle > config.downThreshold + 25) {
                      faults.push({ fault: "rom", message: "Full range" });
                    }
                  } else if (config.primaryJoint === "shoulder" || config.primaryJoint === "ankle") {
                    if (primaryAngle < config.upThreshold - 5) {
                      faults.push({ fault: "lockout", message: "Push to the top" });
                    }
                  }
                  for (const f of faults) {
                    emitTacticalEvent({
                      kind: "form-fault",
                      fault: f.fault,
                      message: f.message,
                      severity: "warn",
                      occurredAt: performance.now(),
                    });
                    setFaultsRef.current.push(f.fault);
                  }
                }
                // Reset extremes for the next rep.
                repMinAngleRef.current = Number.POSITIVE_INFINITY;
                repMaxTorsoLeanRef.current = 0;

                handleRepIncrement(newCount);
              }
            } else {
              phaseRef.current = "up";
              dwellStartRef.current = 0;
            }
          } else {
            // Mid-range — clear pending dwell.
            dwellStartRef.current = 0;
          }
          setCurrentPhase(phaseRef.current);
        } else {
          // Not tracking — still surface framing hint so the user knows when they're set.
          const config = getExerciseConfig(selectedExercise);
          if (allVisible(mirroredLm, config.requiredLandmarks)) {
            setFramingHint(getFramingHint(mirroredLm, config));
          } else {
            setFramingHint("Step back so we can see your full body");
          }
        }
      }
    } catch {}

    animFrameRef.current = requestAnimationFrame(detectPose);
  }, [selectedExercise, handleRepIncrement]);

  useEffect(() => {
    if (cameraReady && poseReady) {
      animFrameRef.current = requestAnimationFrame(detectPose);
    }
    return () => {
      if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
    };
  }, [cameraReady, poseReady, detectPose]);

  useEffect(() => {
    return () => { stopCamera(); };
  }, [stopCamera]);

  // ----- Set lifecycle --------------------------------------------------------------------------

  const startTracking = () => {
    setIsTracking(true);
    setRepCount(0);
    repCountRef.current = 0;
    phaseRef.current = "neutral";
    dwellStartRef.current = 0;
    finishCalledRef.current = false;
    setCurrentPhase("neutral");
    setShowResults(false);
    setFormFeedback(null);
    // Task #421 — reset per-set tactical buffers and bump the set id
    // so any in-flight async fault callbacks (AI tips) for the prior
    // set can detect they're stale and skip aggregation.
    setVelocitiesRef.current = [];
    setFaultsRef.current = [];
    latestVelocityRef.current = null;
    repMinAngleRef.current = Number.POSITIVE_INFINITY;
    repMaxTorsoLeanRef.current = 0;
    setIdRef.current += 1;
    voiceRef.current.speak(currentGuidedStep ? `${currentGuidedStep.exercise.name}, set ${guidedSetsDoneThisStep + 1}` : "Start", "high", "completion");
    cuesRef.current.play("start", { preempt: true }).catch(() => {});
    // Schedule a single motivational mid-set cue ~12s in. The engine
    // debounces so we won't double-fire if the user re-starts a set.
    setTimeout(() => {
      if (trackingRef.current) cuesRef.current.play("motivational").catch(() => {});
    }, 12_000);
  };

  // finishSet needs a stable ref because handleRepIncrement (created early) calls it.
  const finishSetRef = useRef<() => void>();
  const finishingRef = useRef(false);
  finishSetRef.current = async () => {
    if (finishingRef.current) return;
    finishingRef.current = true;
    setIsTracking(false);
    trackingRef.current = false;
    const reps = repCountRef.current;
    setCompletedSets(prev => [...prev, { reps }]);
    setSetCount(prev => prev + 1);
    voiceRef.current.speak("Good job", "high", "completion");
    cuesRef.current.play("complete", { preempt: false }).catch(() => {});

    // Task #421 — Tactical post-set summary. Average the captured rep
    // velocities and surface the worst observed fault. The scheduler
    // gates on prefs.postSetSummaryEnabled internally.
    {
      const vs = setVelocitiesRef.current;
      const avg = vs.length > 0 ? vs.reduce((a, b) => a + b, 0) / vs.length : undefined;
      const worst = setFaultsRef.current[0] ?? null;
      emitTacticalEvent({
        kind: "set-complete",
        reps,
        avgVelocityMps: avg,
        worstFault: worst,
        occurredAt: performance.now(),
      });
    }

    // Skip AI analysis if the user has already burned through today's quota —
    // the server would 429 anyway and we want a friendly, immediate message.
    if (dailyLimitReached) {
      toast({
        title: "Daily AI limit reached",
        description: `You've used all ${videoCoachUsage?.limit} AI form checks for today. Resets at midnight UTC.`,
        variant: "destructive",
      });
      finishingRef.current = false;
      return;
    }

    // Capture frame for AI analysis.
    setAnalyzingForm(true);
    let frameData = "";
    try {
      const captureCanvas = document.createElement("canvas");
      const video = videoRef.current;
      if (video && video.videoWidth > 0) {
        captureCanvas.width = video.videoWidth;
        captureCanvas.height = video.videoHeight;
        const captureCtx = captureCanvas.getContext("2d");
        if (captureCtx) {
          captureCtx.drawImage(video, 0, 0);
          frameData = captureCanvas.toDataURL("image/jpeg", 0.7);
        }
      }
    } catch {}
    formAnalysisMutation.mutate({ exercise: selectedExercise, reps, frameData });

    // Guided mode: persist set + auto-advance.
    if (guidedMode && currentGuidedStep && guidedWorkoutLogId) {
      // Carry forward the user's most recent weight for this exercise so guided
      // logs match what /workout would have written. Falls back to 0 only if
      // there is no prior set anywhere for this program-exercise.
      const peId = currentGuidedStep.programExercise.id;
      const carriedWeight = lastWeightByPeRef.current.get(peId) ?? 0;
      // Await persistence before advancing/finalizing — matches the awaited
      // saveSetMutation pattern in workout.tsx so we never advance past a
      // failed write or finalize a workout missing its last set.
      try {
        await setLogMutation.mutateAsync({
          workoutLogId: guidedWorkoutLogId,
          programExerciseId: peId,
          exerciseId: currentGuidedStep.exercise.id,
          setNumber: guidedSetsDoneThisStep + 1,
          weight: carriedWeight,
          reps,
          rpe: currentGuidedStep.programExercise.rpe ?? 7,
          completed: true,
        });
      } catch {
        toast({ title: "Couldn't save set", description: "Network error — set was not logged. Please retry.", variant: "destructive" });
        finishCalledRef.current = false;
        finishingRef.current = false;
        return;
      }

      // Track for the end-of-workout summary so we can show duration + volume + reps.
      const peLog = completedSetsByPeRef.current.get(peId) ?? [];
      peLog.push({ reps, weight: carriedWeight });
      completedSetsByPeRef.current.set(peId, peLog);

      const newSetsDone = guidedSetsDoneThisStep + 1;
      const lastSetOfExercise = newSetsDone >= currentGuidedStep.targetSets;
      const lastExercise = guidedSteps && guidedIndex >= guidedSteps.length - 1;

      // Start rest timer (skip after last set of last exercise).
      if (!(lastSetOfExercise && lastExercise)) {
        startRestCountdown(parseRest(currentGuidedStep.programExercise.restTime));
      }

      if (lastSetOfExercise) {
        if (lastExercise) {
          // Finalize the workout the same way /workout's Finish button does:
          // PATCH the workout-log with elapsed duration, then advance the
          // user-program's currentDay/currentWeek by mirroring program.daysPerWeek
          // and program.totalWeeks. This lands the athlete on a truly finalized
          // workout summary state when we navigate back.
          setTimeout(async () => {
            voiceRef.current.speak("Workout complete", "high", "completion");
            try {
              const duration = Math.round((Date.now() - guidedStartTimeRef.current) / 60000);
              await apiRequest("PATCH", `/api/workout-logs/${guidedWorkoutLogId}`, { duration });
              if (activeUserProgram && guidedProgram) {
                let nextDay = (activeUserProgram.currentDay ?? 1) + 1;
                let nextWeek = activeUserProgram.currentWeek ?? 1;
                if (nextDay > guidedProgram.daysPerWeek) {
                  nextDay = 1;
                  nextWeek = nextWeek + 1;
                  if (nextWeek > guidedProgram.totalWeeks) nextWeek = guidedProgram.totalWeeks;
                }
                await apiRequest("PATCH", `/api/user-programs/${activeUserProgram.id}`, {
                  currentWeek: nextWeek, currentDay: nextDay,
                });
              }
              queryClient.invalidateQueries({ queryKey: ["/api/active-program"] });
              queryClient.invalidateQueries({ queryKey: ["/api/dashboard"] });
              queryClient.invalidateQueries({ queryKey: ["/api/workout-logs", guidedWorkoutLogId, "sets"] });
            } catch {
              toast({ title: "Couldn't finalize workout", description: "Your sets are saved. Open the workout tab to finish manually.", variant: "destructive" });
            }
            // Stop the camera/pose loop, then hand off to the workout-summary
            // route. workout.tsx renders the share card directly from the
            // persisted set logs when ?summary= is present, matching the
            // post-finish UX of the regular Finish-Workout flow.
            try {
              const stream = videoRef.current?.srcObject as MediaStream | null;
              stream?.getTracks().forEach(t => t.stop());
            } catch {}
            setLocation(`/workout?summary=${guidedWorkoutLogId}`);
          }, 1500);
        } else {
          // Advance to next exercise after a brief pause.
          setTimeout(() => {
            const nextIdx = guidedIndex + 1;
            setGuidedIndex(nextIdx);
            setGuidedSetsDoneThisStep(0);
            setRepCount(0);
            repCountRef.current = 0;
            finishCalledRef.current = false;
            finishingRef.current = false;
          }, 1500);
        }
      } else {
        setGuidedSetsDoneThisStep(newSetsDone);
        finishCalledRef.current = false;
        finishingRef.current = false;
      }
    } else {
      // Standalone mode — release the lock so the next set can start.
      finishCalledRef.current = false;
      finishingRef.current = false;
    }
  };

  const finishSet = () => finishSetRef.current?.();

  const parseRest = (restTime: string | null | undefined): number => {
    if (!restTime) return 90;
    const m = restTime.match(/(\d+)\s*(s|sec|m|min)?/i);
    if (!m) return 90;
    const num = parseInt(m[1], 10);
    const unit = (m[2] || "").toLowerCase();
    return unit.startsWith("m") ? num * 60 : (unit === "" && num <= 10 ? num * 60 : num);
  };

  const startRestCountdown = (seconds: number) => {
    if (restIntervalRef.current) clearInterval(restIntervalRef.current);
    setRestCountdown(seconds);
    restIntervalRef.current = setInterval(() => {
      setRestCountdown(prev => {
        if (prev <= 1) {
          if (restIntervalRef.current) { clearInterval(restIntervalRef.current); restIntervalRef.current = null; }
          voiceRef.current.speak("Rest complete, ready when you are", "high", "completion");
          cuesRef.current.play("rest-end").catch(() => {});
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
  };

  const skipRest = () => {
    if (restIntervalRef.current) { clearInterval(restIntervalRef.current); restIntervalRef.current = null; }
    setRestCountdown(0);
  };

  const resetSession = () => {
    setRepCount(0);
    setSetCount(0);
    setCompletedSets([]);
    setFormFeedback(null);
    setShowResults(false);
    repCountRef.current = 0;
    phaseRef.current = "neutral";
    finishCalledRef.current = false;
  };

  const uniqueExercises = exercises
    ? Array.from(new Set(exercises.map(e => e.name))).sort()
    : [];

  // ---------- Render: pre-camera --------------------------------------------------------------

  if (!cameraActive) {
    return (
      <div className="p-4 pb-24 max-w-lg mx-auto animate-fade-in-up">
        <div className="space-y-1 pt-2 mb-6">
          <p className="text-xs font-medium text-muted-foreground uppercase tracking-widest">AI-Powered</p>
          <h1 className="text-2xl font-extrabold tracking-tight" data-testid="text-video-coach-title">Video Coach</h1>
          {guidedMode && currentGuidedStep && (
            <p className="text-sm text-muted-foreground" data-testid="text-guided-context">
              Guided session · {guidedSteps?.length || 0} exercises
            </p>
          )}
        </div>

        <Card className="overflow-hidden mb-6">
          <div className="relative gradient-hero p-8 flex flex-col items-center text-center">
            <div className="w-20 h-20 rounded-2xl gradient-primary flex items-center justify-center mb-5 shadow-lg glow-primary">
              <Video className="h-10 w-10 text-primary-foreground" />
            </div>
            <h2 className="text-lg font-bold text-foreground mb-2">
              {guidedMode ? "Guided Workout with AI Coach" : "Real-Time Form Analysis"}
            </h2>
            <p className="text-sm text-muted-foreground mb-6 max-w-xs">
              {guidedMode
                ? "We'll count your reps, call out the last few, and log every set automatically."
                : "Record your lifts and get instant AI-powered form guidance for every rep with automatic rep counting."}
            </p>
            <Button
              size="lg"
              className="h-12 px-8 rounded-xl font-bold glow-primary"
              onClick={startCamera}
              disabled={cameraStarting}
              data-testid="button-start-camera"
            >
              {cameraStarting ? (
                <>
                  <Loader2 className="mr-2 h-5 w-5 animate-spin" />
                  Starting camera...
                </>
              ) : (
                <>
                  <Camera className="mr-2 h-5 w-5" />
                  Open Camera
                </>
              )}
            </Button>
            {videoCoachUsage && (
              <p
                className="mt-4 text-xs text-muted-foreground"
                data-testid="text-video-coach-quota"
              >
                {dailyLimitReached ? (
                  <span className="text-red-300 font-semibold">
                    Daily AI form-check limit reached ({videoCoachUsage.limit}/day) — resets at midnight UTC.
                  </span>
                ) : (
                  <>
                    AI form checks today: <span className="font-semibold text-foreground">{videoCoachUsage.used}/{videoCoachUsage.limit}</span> · {videoCoachUsage.remaining} left
                  </>
                )}
              </p>
            )}
          </div>
        </Card>

        {cameraError && (
          <Card className="mb-6 border-red-500/40 bg-red-500/5" data-testid="panel-camera-error">
            <CardContent className="p-4 flex items-start gap-3">
              <div className="w-9 h-9 rounded-none bg-red-500/15 border border-red-500/40 flex items-center justify-center shrink-0">
                <ShieldAlert className="h-4 w-4 text-red-400" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-bold text-red-300" data-testid="text-camera-error-title">{cameraError.title}</p>
                <p className="text-xs text-muted-foreground mt-1" data-testid="text-camera-error-message">{cameraError.message}</p>
                {cameraError.hint && (
                  <p className="text-xs text-foreground/80 mt-2" data-testid="text-camera-error-hint">{cameraError.hint}</p>
                )}
              </div>
            </CardContent>
          </Card>
        )}

        {!guidedMode && (
          <div className="grid grid-cols-2 gap-3 mb-6">
            <Link href="/form-audit">
              <Card className="cursor-pointer hover-elevate active-elevate-2 border-blue-500/30 h-full" data-testid="card-form-audit">
                <CardContent className="p-4 flex flex-col items-start gap-2">
                  <div className="w-9 h-9 rounded-none bg-[var(--ink-2)] border border-[var(--ink-5)] flex items-center justify-center">
                    <Upload className="h-4 w-4 text-blue-400" />
                  </div>
                  <div>
                    <p className="text-sm font-bold">Form Audit</p>
                    <p className="text-[10px] text-muted-foreground">Upload a lift for coach review</p>
                  </div>
                </CardContent>
              </Card>
            </Link>
            <Link href="/coach-feedback">
              <Card className="cursor-pointer hover-elevate active-elevate-2 h-full" data-testid="card-coach-feedback">
                <CardContent className="p-4 flex flex-col items-start gap-2">
                  <div className="w-9 h-9 rounded-lg bg-primary/10 border border-primary/30 flex items-center justify-center">
                    <MessageSquare className="h-4 w-4 text-primary" />
                  </div>
                  <div>
                    <p className="text-sm font-bold">Coach Feedback</p>
                    <p className="text-[10px] text-muted-foreground">See your latest reviews</p>
                  </div>
                </CardContent>
              </Card>
            </Link>
          </div>
        )}

        <div className="space-y-3 animate-fade-in-up stagger-2">
          <h3 className="text-xs font-bold uppercase tracking-widest text-muted-foreground">How It Works</h3>
          <div className="grid gap-3">
            {[
              { icon: Camera, title: "Point your camera", desc: "Set up your phone or webcam to capture your full body during lifts" },
              { icon: Eye, title: "AI tracks your body", desc: "33-point body tracking with visibility checks so only real reps count" },
              { icon: Target, title: "Voice-guided counting", desc: "Hear your reps spoken aloud plus three-two-one cues at the finish" },
              { icon: Sparkles, title: "Form feedback", desc: "After each set, AI analyzes your form and gives specific coaching tips" },
            ].map((step, i) => (
              <Card key={i} className="premium-card">
                <CardContent className="p-4 flex items-start gap-3">
                  <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center shrink-0 mt-0.5">
                    <step.icon className="h-5 w-5 text-primary" />
                  </div>
                  <div>
                    <p className="text-sm font-semibold">{step.title}</p>
                    <p className="text-xs text-muted-foreground mt-0.5">{step.desc}</p>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        </div>

        {completedSets.length > 0 && (
          <div className="mt-6 animate-fade-in-up">
            <h3 className="text-xs font-bold uppercase tracking-widest text-muted-foreground mb-3">Session Summary</h3>
            <Card>
              <CardContent className="p-4">
                <div className="grid grid-cols-2 gap-3">
                  <div className="text-center">
                    <p className="text-2xl font-extrabold stat-number">{completedSets.length}</p>
                    <p className="text-[10px] text-muted-foreground font-medium">Sets</p>
                  </div>
                  <div className="text-center">
                    <p className="text-2xl font-extrabold stat-number">{completedSets.reduce((s, c) => s + c.reps, 0)}</p>
                    <p className="text-[10px] text-muted-foreground font-medium">Total Reps</p>
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>
        )}
      </div>
    );
  }

  // ---------- Render: in-camera ---------------------------------------------------------------

  return (
    <div className="max-w-lg mx-auto animate-fade-in">
      {/* First-run modal — auto-hidden after introCompletedAt is set. */}
      <VoiceCoachIntro />
      <div className="relative bg-black overflow-hidden" style={{ aspectRatio: "4/3" }}>
        <video
          ref={videoRef}
          className="absolute inset-0 w-full h-full object-cover"
          style={{ transform: "scaleX(-1)", WebkitTransform: "scaleX(-1)", willChange: "transform" }}
          playsInline
          autoPlay
          muted
          data-testid="video-camera-feed"
        />
        {poseReady && (
          <canvas
            ref={canvasRef}
            className="absolute inset-0 w-full h-full"
            style={{ pointerEvents: "none", willChange: "contents" }}
            data-testid="canvas-pose-overlay"
          />
        )}

        {!cameraReady && (
          <div className="absolute inset-0 flex items-center justify-center bg-black z-30" data-testid="overlay-camera-starting">
            <div className="text-center">
              <Loader2 className="h-8 w-8 animate-spin text-primary mx-auto mb-2" />
              <p className="text-sm text-white font-medium">Starting camera...</p>
            </div>
          </div>
        )}

        {cameraReady && loadingPose && (
          <div className="absolute inset-0 flex items-center justify-center bg-black/60 z-30">
            <div className="text-center">
              <Loader2 className="h-8 w-8 animate-spin text-primary mx-auto mb-2" />
              <p className="text-sm text-white font-medium">Loading AI pose detection...</p>
            </div>
          </div>
        )}

        {framingHint && cameraReady && poseReady && (
          <div className="absolute top-1/2 left-4 right-4 -translate-y-1/2 z-30 pointer-events-none flex justify-center">
            <div className="bg-amber-500/90 text-white text-xs font-bold px-3 py-2 rounded-lg backdrop-blur-sm flex items-center gap-2" data-testid="text-framing-hint">
              <Eye className="h-3.5 w-3.5" />
              {framingHint}
            </div>
          </div>
        )}

        <LiveFormCue angles={currentAngles} config={exerciseConfig} />

        {isTracking && (
          <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-20">
            <div className="bg-black/70 backdrop-blur-sm rounded-2xl px-6 py-3 flex items-center gap-6">
              <div className="text-center">
                <p className="text-3xl font-extrabold text-white stat-number" data-testid="text-rep-count">{repCount}</p>
                <p className="text-[9px] text-white/60 uppercase tracking-widest font-medium">
                  {targetRepsRef.current > 0 ? `Reps · target ${targetRepsRef.current}` : "Reps"}
                </p>
              </div>
              <div className="w-px h-8 bg-white/20" />
              <div className="text-center">
                <p className="text-lg font-bold text-white stat-number">
                  {currentGuidedStep ? `${guidedSetsDoneThisStep + 1}/${currentGuidedStep.targetSets}` : setCount + 1}
                </p>
                <p className="text-[9px] text-white/60 uppercase tracking-widest font-medium">Set</p>
              </div>
              <div className="w-px h-8 bg-white/20" />
              <div className={`w-3 h-3 rounded-full ${
                currentPhase === "down" ? "bg-amber-400" :
                currentPhase === "up" ? "bg-emerald-400" :
                "bg-white/40"
              }`} />
            </div>
          </div>
        )}

        <div className="absolute top-4 right-4 z-20 flex items-center gap-2">
          <Button
            variant="ghost"
            size="icon"
            className="bg-black/50 text-white rounded-full h-9 w-9 backdrop-blur-sm"
            onClick={() => voice.setMuted(!voice.muted)}
            data-testid="button-toggle-voice"
            title={voice.muted ? "Unmute coach voice" : "Mute coach voice"}
          >
            {voice.muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          </Button>
          {/* Shared settings sheet — also surfaces the cue library editor. */}
          <VoiceSettingsSheet
            contextKeys={cueContextKeys}
            pageLabel={selectedExercise}
            trigger={
              <Button
                variant="ghost"
                size="icon"
                className="bg-black/50 text-white rounded-full h-9 w-9 backdrop-blur-sm"
                data-testid="button-voice-settings"
                title="Voice cue settings"
              >
                <SettingsIcon className="h-4 w-4" />
              </Button>
            }
          />
          <Button
            variant="ghost"
            size="icon"
            className="bg-black/50 text-white rounded-full h-9 w-9 backdrop-blur-sm"
            onClick={stopCamera}
            data-testid="button-stop-camera"
          >
            <X className="h-5 w-5" />
          </Button>
        </div>
      </div>

      <div className="p-4 pb-24 space-y-4">
        {currentGuidedStep ? (
          <div
            className="flex items-center justify-between gap-2 px-3 py-2 rounded-md border"
            style={{ borderColor: "hsl(var(--border))", background: "hsl(var(--muted) / 0.4)" }}
            data-testid="banner-guided-current"
          >
            <div className="min-w-0">
              <p className="text-[10px] uppercase tracking-widest text-muted-foreground font-bold">Now</p>
              <p className="text-sm font-bold truncate">{currentGuidedStep.exercise.name}</p>
              <p className="text-[11px] text-muted-foreground">
                Set {guidedSetsDoneThisStep + 1} of {currentGuidedStep.targetSets} · target {currentGuidedStep.targetReps} reps
              </p>
            </div>
            <Badge variant="secondary" className="text-[10px]">
              {guidedIndex + 1}/{guidedSteps?.length || 0}
            </Badge>
          </div>
        ) : (
          <div className="flex items-center gap-3">
            <Select value={selectedExercise} onValueChange={setSelectedExercise} data-testid="select-exercise">
              <SelectTrigger className="flex-1 h-11 rounded-xl font-medium" data-testid="trigger-exercise-select">
                <SelectValue placeholder="Select exercise" />
              </SelectTrigger>
              <SelectContent className="max-h-60">
                {uniqueExercises.map(name => (
                  <SelectItem key={name} value={name}>{name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}

        {restCountdown > 0 && (
          <div
            className="flex items-center justify-between gap-3 px-3 py-2 rounded-md border"
            style={{ borderColor: "hsl(var(--border))", background: "hsl(var(--accent) / 0.2)" }}
            data-testid="banner-rest-countdown"
          >
            <div>
              <p className="text-[10px] uppercase tracking-widest text-muted-foreground font-bold">Rest</p>
              <p className="text-lg font-extrabold tabular-nums" data-testid="text-rest-countdown">
                {Math.floor(restCountdown / 60)}:{(restCountdown % 60).toString().padStart(2, "0")}
              </p>
            </div>
            <Button size="sm" variant="outline" onClick={skipRest} data-testid="button-skip-rest">Skip rest</Button>
          </div>
        )}

        <div className="flex gap-3">
          {!isTracking ? (
            <Button
              className="flex-1 h-12 rounded-xl font-bold glow-primary"
              onClick={startTracking}
              disabled={!poseReady || restCountdown > 0}
              data-testid="button-start-tracking"
            >
              <Play className="mr-2 h-5 w-5" />
              {currentGuidedStep ? `Start Set ${guidedSetsDoneThisStep + 1}` : "Start Set"}
            </Button>
          ) : (
            <Button
              className="flex-1 h-12 rounded-xl font-bold"
              variant="destructive"
              onClick={finishSet}
              data-testid="button-finish-set"
            >
              <Square className="mr-2 h-5 w-5" />
              Finish Set ({repCount} reps)
            </Button>
          )}
          {!guidedMode && (
            <Button
              variant="outline"
              size="icon"
              className="h-12 w-12 rounded-xl"
              onClick={resetSession}
              data-testid="button-reset-session"
            >
              <RotateCcw className="h-5 w-5" />
            </Button>
          )}
        </div>

        {poseReady && !isTracking && (
          <div className="flex flex-wrap gap-2">
            {exerciseConfig.formChecks.map((check, i) => (
              <Badge key={i} variant="secondary" className="text-[10px] font-medium">
                <Eye className="h-3 w-3 mr-1" />
                {check}
              </Badge>
            ))}
          </div>
        )}

        {analyzingForm && (
          <Card className="animate-scale-in">
            <CardContent className="p-5 flex items-center gap-4">
              <Loader2 className="h-6 w-6 animate-spin text-primary shrink-0" />
              <div>
                <p className="text-sm font-semibold">Analyzing your form...</p>
                <p className="text-xs text-muted-foreground">AI is reviewing your technique</p>
              </div>
            </CardContent>
          </Card>
        )}

        {showResults && formFeedback && (
          <div className="space-y-3 animate-fade-in-up">
            <Card className="overflow-hidden">
              <div className="p-4 gradient-hero">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-xs text-white/60 uppercase tracking-widest font-medium">Form Score</p>
                    <p className="text-3xl font-extrabold text-white stat-number">{formFeedback.score}/10</p>
                  </div>
                  <div className={`w-14 h-14 rounded-2xl flex items-center justify-center ${
                    formFeedback.score >= 8 ? "bg-emerald-500" :
                    formFeedback.score >= 6 ? "bg-amber-500" : "bg-red-500"
                  }`}>
                    {formFeedback.score >= 8 ? <Check className="h-7 w-7 text-white" /> :
                     formFeedback.score >= 6 ? <AlertTriangle className="h-7 w-7 text-white" /> :
                     <X className="h-7 w-7 text-white" />}
                  </div>
                </div>
              </div>
              <CardContent className="p-4">
                <p className="text-sm text-foreground leading-relaxed">{formFeedback.analysis}</p>
              </CardContent>
            </Card>

            {formFeedback.goodPoints.length > 0 && (
              <Card>
                <CardContent className="p-4 space-y-2">
                  <p className="text-xs font-bold uppercase tracking-widest text-emerald-500 flex items-center gap-1.5">
                    <CircleCheck className="h-3.5 w-3.5" /> What you did well
                  </p>
                  {formFeedback.goodPoints.map((point, i) => (
                    <p key={i} className="text-sm text-muted-foreground pl-5">{point}</p>
                  ))}
                </CardContent>
              </Card>
            )}

            {formFeedback.tips.length > 0 && (
              <Card>
                <CardContent className="p-4 space-y-2">
                  <p className="text-xs font-bold uppercase tracking-widest text-amber-500 flex items-center gap-1.5">
                    <TrendingUp className="h-3.5 w-3.5" /> Areas to improve
                  </p>
                  {formFeedback.tips.map((tip, i) => (
                    <p key={i} className="text-sm text-muted-foreground pl-5">{tip}</p>
                  ))}
                </CardContent>
              </Card>
            )}
          </div>
        )}

        {completedSets.length > 0 && (
          <div className="animate-fade-in-up">
            <h3 className="text-xs font-bold uppercase tracking-widest text-muted-foreground mb-3">Completed Sets</h3>
            <Card>
              <CardContent className="p-0 divide-y divide-border/50">
                {completedSets.map((set, i) => (
                  <div key={i} className="flex items-center justify-between px-4 py-3">
                    <div className="flex items-center gap-3">
                      <div className="w-7 h-7 rounded-lg bg-primary/10 flex items-center justify-center">
                        <span className="text-[10px] font-bold text-primary">{i + 1}</span>
                      </div>
                      <span className="text-sm font-semibold">Set {i + 1}</span>
                    </div>
                    <Badge variant="secondary" className="font-bold">{set.reps} reps</Badge>
                  </div>
                ))}
              </CardContent>
            </Card>
          </div>
        )}
      </div>
    </div>
  );
}
