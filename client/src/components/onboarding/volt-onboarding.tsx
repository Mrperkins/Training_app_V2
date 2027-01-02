// Task #382 — Aithōs-styled athlete onboarding flow.
// Three phases: Core (9 steps) → Bridge → Deep (12 optional steps) → Generating.
// Replaces the legacy 6-step OnboardingFlow inside profile.tsx. Built on top
// of the Aithōs design tokens (see ../../lib/volt.tsx); inline styles are used
// for the more bespoke pieces (display headers, neon buttons, generating arc).
import { track } from "@/lib/monitor";
import { MIN_AGE } from "@shared/signup";
import { todayKey } from "@/lib/dates";
import { GOAL_PROFILES, ONBOARDING_GOAL_TO_TRAINING_GOAL, onboardingSecondaryGoalWrite, onboardingSecondaryPrimary, secondaryGoalCalorieNote, secondaryGoalOf, secondaryGoalOptions, secondaryGoalSummary, type TrainingGoalKey } from "@shared/training-goals";
import { GOAL_SUB_TYPE_META, goalSubTypeOf } from "@/lib/goal-projection";
import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { useLocation } from "wouter";
import { useAuth } from "@/hooks/use-auth";
import { C, tint } from "@/lib/volt";
import {
  ChevronLeft, ChevronRight, Check, Plus, Minus,
  User, Activity, Target, Dumbbell, Heart,
  Trophy, Moon, Briefcase, Zap, AlertTriangle,
  Sparkles, Clock, Smile, MessageCircle,
  ArrowRight, Loader2,
  type LucideIcon,
} from "lucide-react";
import type { PathwayKey } from "@shared/pathways";
import { SKINS, type SkinId } from "@/lib/skins";
import { EquipmentScanner } from "@/components/equipment-scanner";
import { ONBOARDING_EQUIPMENT_LABELS, labelsFromTokens, tokensFromLabels } from "@shared/equipment";
import { applySkin } from "@/lib/theme";
import { friendlyError } from "@/lib/errors";

// ── Types ─────────────────────────────────────────────────────────────
export interface VoltOnboardingProfile {
  name?: string | null;
  sex?: string | null;
  age?: number | null;
  heightInches?: number | null;
  currentWeightLb?: number | null;
  bodyFatPercent?: number | null;
  goalType?: string | null;
  trainingGoal?: string | null;
  secondaryGoal?: string | null;
  pathway?: PathwayKey | null;
  trainingExperience?: string | null;
  daysPerWeek?: number | null;
  sessionLengthMinutes?: number | null;
  equipment?: string[] | null;
  injuries?: string[] | null;
  dietaryPrefs?: string[] | null;
  sport?: string[] | null;
  typicalSleepHours?: number | null;
  sleepQuality?: string | null;
  stressLevelOnboarding?: string | null;
  occupation?: string | null;
  jobActivity?: string | null;
  limiters?: string[] | null;
  physiquePriorities?: string[] | null;
  cardioModalities?: string[] | null;
  cardioFrequency?: number | null;
  trainingTime?: string | null;
  supplements?: string[] | null;
  motivationStyle?: string | null;
  coachStyle?: string | null;
  recoveryTools?: string[] | null;
  targetBodyFatPercent?: number | null;
  targetWeightLb?: number | null;
  targetTimelineWeeks?: number | null;
  isBreastfeeding?: boolean | null;
  postpartumStartDate?: string | null;
  weddingEventDate?: string | null;
  dueDate?: string | null;
  activityLevel?: string | null;
  onboardingCompleted?: boolean;
}

interface Props {
  existingProfile: VoltOnboardingProfile | null;
}

// ── Color palette aligned to spec D = { bg #090909, volt #C8FF00 } ────
const D = {
  bg: "var(--ink)",
  card: "var(--ink-3)",
  card2: "var(--ink-4)",
  border: "var(--seam)",
  border2: "var(--seam-b)",
  volt: "var(--volt)",
  teal: "#5AC8FA",
  white: "var(--t1)",
  off: "var(--t2)",
  muted: "var(--t5)",
  soft: "var(--t4)",
  red: "#FF453A",
  orange: "#FF9F0A",
  green: "#30D158",
  disp: "var(--font-display)",
  sans: "var(--font-sans)",
};

// ── Choice option lists (spec) ────────────────────────────────────────
const GOALS = [
  { id: "lose_fat", label: "Lose Fat", icon: Target, desc: "Drop body fat, keep strength." },
  { id: "gain_muscle", label: "Build Muscle", icon: Dumbbell, desc: "Add lean mass with progressive overload." },
  { id: "recomp", label: "Body Recomposition", icon: Activity, desc: "Lose fat and gain muscle in parallel." },
  { id: "strength", label: "Get Stronger", icon: Zap, desc: "Maximize your big lifts." },
  { id: "performance", label: "Athletic Performance", icon: Trophy, desc: "Train for sport, not the mirror." },
  { id: "wedding", label: "Wedding Prep", icon: Heart, desc: "Date-anchored peaking block." },
  { id: "postpartum", label: "Postpartum Return", icon: Heart, desc: "Pelvic-floor-aware recovery." },
  { id: "prenatal", label: "Prenatal Training", icon: Heart, desc: "Trimester-aware safe programming." },
  { id: "rehab", label: "Rehab / Recovery", icon: Heart, desc: "Pain-gated progressive return." },
  // Task #415 — Longevity / Healthspan goal. Routes onboarding into the
  // healthspan pathway so VO2/ApoB/BMD trajectories drive programming.
  { id: "longevity", label: "Healthspan / Longevity", icon: Heart, desc: "Optimize for the next 30 years (VO₂, ApoB, BMD)." },
  { id: "maintain", label: "Maintain & Feel Good", icon: Smile, desc: "Stay consistent, no aggressive deficit." },
];

const EXPERIENCE = [
  { id: "beginner", label: "Beginner", desc: "Less than 1 year of consistent training" },
  { id: "intermediate", label: "Intermediate", desc: "1-3 years; familiar with main lifts" },
  { id: "advanced", label: "Advanced", desc: "3+ years; programming knowledge" },
];

const EQUIPMENT = ONBOARDING_EQUIPMENT_LABELS;

const INJURIES = [
  "Lower Back", "Knees", "Shoulders", "Hips", "Wrists",
  "Elbows", "Neck", "Ankles", "Hamstrings", "None",
];

const DIETS = [
  "Omnivore", "High Protein", "Low Carb", "Keto", "Mediterranean",
  "Vegetarian", "Vegan", "Pescatarian", "Gluten-Free", "Dairy-Free",
  "Intermittent Fasting", "No Restrictions",
];

const SPORTS = [
  "CrossFit", "Powerlifting", "Bodybuilding", "Running", "Cycling",
  "Swimming", "Hyrox", "Soccer", "Basketball", "Tennis",
  "Climbing", "Martial Arts", "Triathlon", "Hiking", "Yoga",
];

const STRESS = [
  { id: "low", label: "Low" },
  { id: "moderate", label: "Moderate" },
  { id: "high", label: "High" },
  { id: "very_high", label: "Very High" },
];

const SLEEP_QUALITY = [
  { id: "poor", label: "Poor", desc: "Restless, frequently wake up" },
  { id: "fair", label: "Fair", desc: "Some interruptions" },
  { id: "good", label: "Good", desc: "Mostly restful" },
  { id: "great", label: "Great", desc: "Deep and refreshing" },
];

const JOB_ACTIVITY = [
  { id: "sedentary", label: "Mostly Sitting", desc: "Desk job, little movement" },
  { id: "light", label: "Light", desc: "Some standing/walking" },
  { id: "moderate", label: "Moderate", desc: "On feet most of the day" },
  { id: "heavy", label: "Heavy", desc: "Physical labor / always moving" },
];

const LIMITERS = [
  "Time", "Energy", "Motivation", "Nutrition", "Sleep",
  "Stress", "Equipment Access", "Knowing What to Do",
];

const PHYSIQUE_PRIORITIES = [
  "Chest", "Back", "Shoulders", "Arms", "Glutes",
  "Quads", "Hamstrings", "Calves", "Core", "Overall Symmetry",
];

const CARDIO_MODALITIES = [
  "Running", "Walking", "Cycling", "Rowing", "Swimming",
  "Stair Climber", "Elliptical", "HIIT Classes", "None",
];

const TRAINING_TIME = [
  { id: "morning", label: "Morning", desc: "Before noon" },
  { id: "midday", label: "Midday", desc: "Noon to 4 PM" },
  { id: "evening", label: "Evening", desc: "After 4 PM" },
  { id: "flexible", label: "Flexible", desc: "Whenever I can" },
];

const SUPPLEMENTS = [
  "Protein Powder", "Creatine", "Multivitamin", "Omega-3",
  "Vitamin D", "Pre-workout", "Magnesium", "Caffeine",
  "Ashwagandha", "Collagen", "None",
];

const MOTIVATION = [
  { id: "gentle", label: "Gentle Encouragement", desc: "Kind, supportive nudges" },
  { id: "encouraging", label: "Positive & Upbeat", desc: "Celebrate every win" },
  { id: "tough", label: "Tough Love", desc: "Push me when I'm slacking" },
  { id: "data", label: "Just the Data", desc: "Numbers over emotion" },
];

const COACH_STYLE = [
  { id: "analytical", label: "Analytical", desc: "Explain the why behind every choice" },
  { id: "motivational", label: "Motivational", desc: "Energy and hype" },
  { id: "direct", label: "Direct", desc: "Tell me what to do, no fluff" },
  { id: "adaptive", label: "Adaptive", desc: "Read the room and adjust" },
];

const RECOVERY_TOOLS = [
  "Foam Roller", "Massage Gun", "Lacrosse Ball", "Resistance Bands",
  "Cold Plunge", "Sauna", "Hot Tub", "Compression Boots",
  "Yoga Mat", "Heating Pad", "Nothing",
];

// Pathway mapping for goals that require extra detail.
const GOAL_TO_PATHWAY: Record<string, PathwayKey | null> = {
  lose_fat: "fatLoss",
  gain_muscle: "hypertrophy",
  recomp: "recomp",
  maintain: null,
  strength: "hypertrophy",
  performance: "hypertrophy",
  wedding: "wedding",
  postpartum: "postpartum",
  prenatal: "intrapartum",
  rehab: "rehab",
  longevity: "healthspan",
};

const GOAL_TO_GOAL_TYPE: Record<string, string> = {
  lose_fat: "lose_fat",
  gain_muscle: "gain_muscle",
  recomp: "recomp",
  maintain: "maintain",
  strength: "gain_muscle",
  performance: "gain_muscle",
  wedding: "lose_fat",
  postpartum: "recomp",
  prenatal: "maintain",
  rehab: "maintain",
  longevity: "maintain",
};

const JOB_TO_ACTIVITY_LEVEL: Record<string, string> = {
  sedentary: "sedentary",
  light: "lightly_active",
  moderate: "moderately_active",
  heavy: "very_active",
};

// ── Primitives ────────────────────────────────────────────────────────
function Shell({ children }: { children: ReactNode }) {
  return (
    <div
      style={{
        minHeight: "100vh",
        background: D.bg,
        color: D.white,
        fontFamily: D.sans,
        display: "flex",
        flexDirection: "column",
      }}
      data-testid="shell-onboarding"
    >
      <style>{`
        @keyframes voltSpin { to { transform: rotate(360deg); } }
        @keyframes voltFade { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: translateY(0); } }
      `}</style>
      {children}
    </div>
  );
}

function ProgressBar({ pct, accent = D.volt }: { pct: number; accent?: string }) {
  return (
    <div style={{ height: 3, background: D.border, position: "relative", flexShrink: 0 }}>
      <div
        style={{
          height: "100%",
          width: `${Math.min(100, Math.max(0, pct))}%`,
          background: accent,
          boxShadow: `0 0 10px ${accent}80`,
          transition: "width 0.4s cubic-bezier(.4,0,.2,1)",
        }}
      />
    </div>
  );
}

function StepHeader({
  eyebrow,
  title,
  subtitle,
  accent = D.volt,
}: {
  eyebrow?: string;
  title: string;
  subtitle?: string;
  accent?: string;
}) {
  return (
    <div style={{ marginBottom: 24, animation: "voltFade 0.35s ease" }}>
      {eyebrow && (
        <div
          style={{
            color: accent,
            fontSize: 10,
            fontWeight: 700,
            letterSpacing: 2,
            textTransform: "uppercase",
            marginBottom: 8,
          }}
        >
          {eyebrow}
        </div>
      )}
      <h1
        style={{
          fontFamily: D.disp,
          fontSize: 36,
          lineHeight: 1.05,
          fontWeight: 400,
          margin: 0,
          letterSpacing: 1,
          color: D.white,
        }}
        data-testid="text-onboarding-step-title"
      >
        {title}
      </h1>
      {subtitle && (
        <p className="onb-sub" style={{ color: D.soft, fontSize: 14, marginTop: 8, lineHeight: 1.4 }}>{subtitle}</p>
      )}
    </div>
  );
}

function SelectCard({
  active,
  onClick,
  icon: Icon,
  title,
  subtitle,
  accent = D.volt,
  testId,
  danger = false,
}: {
  active: boolean;
  onClick: () => void;
  icon?: LucideIcon;
  title: string;
  subtitle?: string;
  accent?: string;
  testId?: string;
  danger?: boolean;
}) {
  const accentColor = danger ? D.red : accent;
  return (
    <button
      type="button"
      onClick={onClick}
      data-testid={testId}
      style={{
        width: "100%",
        textAlign: "left",
        padding: "14px 14px",
        background: active ? tint(accentColor, 10) : D.card,
        border: `1px solid ${active ? accentColor : D.border}`,
        borderLeft: `3px solid ${active ? accentColor : "transparent"}`,
        cursor: "pointer",
        display: "flex",
        alignItems: "center",
        gap: 12,
        color: D.white,
        fontFamily: D.sans,
        transition: "all 0.15s ease",
      }}
    >
      {Icon && (
        <span style={{ flexShrink: 0, display: "inline-flex" }}>
          <Icon size={18} color={active ? accentColor : D.soft} />
        </span>
      )}
      <span style={{ flex: 1, minWidth: 0 }}>
        <span
          style={{
            display: "block",
            fontSize: 14,
            fontWeight: active ? 700 : 500,
            color: active ? D.white : D.off,
          }}
        >
          {title}
        </span>
        {subtitle && (
          <span style={{ display: "block", fontSize: 11, color: D.soft, marginTop: 2 }}>{subtitle}</span>
        )}
      </span>
      {active && <Check size={16} color={accentColor} />}
    </button>
  );
}

function Chip({
  active,
  onClick,
  label,
  accent = D.volt,
  testId,
  danger = false,
  disabled = false,
}: {
  active: boolean;
  onClick: () => void;
  label: string;
  accent?: string;
  testId?: string;
  danger?: boolean;
  disabled?: boolean;
}) {
  const color = danger ? D.red : accent;
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      data-testid={testId}
      style={{
        padding: "8px 14px",
        background: active ? tint(color, 14) : D.card,
        border: `1px solid ${active ? color : D.border}`,
        color: active ? color : disabled ? D.muted : D.off,
        fontSize: 12,
        fontWeight: 600,
        fontFamily: D.sans,
        cursor: disabled ? "not-allowed" : "pointer",
        opacity: disabled ? 0.5 : 1,
        borderRadius: 999,
        transition: "all 0.12s ease",
      }}
    >
      {label}
    </button>
  );
}

function Stepper({
  value,
  onChange,
  min,
  max,
  step = 1,
  unit,
  testId,
  label,
  display,
  parseTyped,
}: {
  value: number;
  onChange: (n: number) => void;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  testId?: string;
  /** Name read out for the number she can type. */
  label?: string;
  display?: (n: number) => string;
  parseTyped?: (s: string) => number;
}) {
  // What she is typing, so "1" on the way to "165" isn't corrected mid-word.
  const [typing, setTyping] = useState<string | null>(null);
  const dec = () => onChange(Math.max(min, +(value - step).toFixed(2)));
  const inc = () => onChange(Math.min(max, +(value + step).toFixed(2)));
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
      <button
        type="button"
        onClick={dec}
        data-testid={testId ? `${testId}-dec` : undefined}
        style={btnIconStyle()}
        aria-label="Decrease"
      >
        <Minus size={16} color={D.white} />
      </button>
      <label style={{ flex: 1, display: "flex", alignItems: "baseline", justifyContent: "center", gap: 6, minWidth: 0 }}>
        <input
          type="text"
          inputMode={step % 1 ? "decimal" : "numeric"}
          aria-label={label}
          value={typing ?? (display ? display(value) : String(value))}
          onFocus={e => { setTyping(String(value)); const el = e.currentTarget; requestAnimationFrame(() => el.select()); }}
          onChange={e => {
            setTyping(e.target.value);
            const n = parseTyped ? parseTyped(e.target.value) : parseFloat(e.target.value.replace(",", "."));
            if (Number.isFinite(n) && n >= min && n <= max) onChange(+n.toFixed(2));
          }}
          onBlur={() => setTyping(null)}
          data-testid={testId}
          style={{
            width: "100%", maxWidth: 170, minWidth: 0, textAlign: unit ? "right" : "center", background: "transparent", border: "none",
            borderBottom: `1px dashed ${D.border2}`, outline: "none", padding: "0 0 4px",
            fontFamily: D.disp, fontSize: 40, color: D.volt, letterSpacing: 1, lineHeight: 1,
          }}
        />
        {unit && <span style={{ color: D.soft, fontSize: 14, fontFamily: D.sans }}>{unit}</span>}
      </label>
      <button
        type="button"
        onClick={inc}
        data-testid={testId ? `${testId}-inc` : undefined}
        style={btnIconStyle()}
        aria-label="Increase"
      >
        <Plus size={16} color={D.white} />
      </button>
    </div>
  );
}

function btnIconStyle(): CSSProperties {
  return {
    width: 44, height: 44,
    background: D.card2,
    border: `1px solid ${D.border2}`,
    color: D.white,
    cursor: "pointer",
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 8,
  };
}

function SliderRow({
  label, value, onChange, min, max, step = 1, unit, accent = D.volt, testId, displayValue,
}: {
  label: string;
  value: number;
  onChange: (n: number) => void;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  accent?: string;
  testId?: string;
  displayValue?: string;
}) {
  const pct = max > min ? ((value - min) / (max - min)) * 100 : 0;
  return (
    <div style={{ background: D.card, border: `1px solid ${D.border}`, padding: 16, borderRadius: 8 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 12 }}>
        <span style={{ color: D.soft, fontSize: 11, letterSpacing: 1.5, textTransform: "uppercase", fontWeight: 700 }}>{label}</span>
        <span style={{ color: accent, fontFamily: D.disp, fontSize: 22 }}>
          {displayValue ?? value}
          {unit && <span style={{ color: D.soft, fontSize: 12, marginLeft: 4, fontFamily: D.sans }}>{unit}</span>}
        </span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={e => onChange(parseFloat(e.target.value))}
        data-testid={testId}
        style={{
          width: "100%",
          appearance: "none",
          height: 4,
          background: `linear-gradient(to right, ${accent} 0%, ${accent} ${pct}%, ${D.border2} ${pct}%, ${D.border2} 100%)`,
          outline: "none",
          cursor: "pointer",
        }}
      />
      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 9, color: D.muted, marginTop: 6 }}>
        <span>{min}{unit ?? ""}</span>
        <span>{max}{unit ?? ""}</span>
      </div>
    </div>
  );
}

function TextInput({
  value, onChange, placeholder, testId, type = "text",
}: {
  value: string;
  onChange: (s: string) => void;
  placeholder?: string;
  testId?: string;
  type?: string;
}) {
  return (
    <input
      type={type}
      value={value}
      onChange={e => onChange(e.target.value)}
      placeholder={placeholder}
      data-testid={testId}
      style={{
        width: "100%",
        background: D.card,
        border: `1px solid ${D.border}`,
        color: D.white,
        padding: "14px 16px",
        fontSize: 16,
        fontFamily: D.sans,
        outline: "none",
        borderRadius: 8,
      }}
    />
  );
}

// ── Imperial ↔ Metric helpers ─────────────────────────────────────────
function lbToKg(lb: number) { return +(lb * 0.453592).toFixed(1); }
function kgToLb(kg: number) { return Math.round(kg / 0.453592); }
function inToCm(inches: number) { return Math.round(inches * 2.54); }
function cmToIn(cm: number) { return Math.round(cm / 2.54); }
/** 5'8", 5 8, 5ft 8in or plain inches. */
function typedInches(text: string): number {
  const nums = (text.match(/\d+(?:[.,]\d+)?/g) ?? []).map(n => parseFloat(n.replace(",", ".")));
  if (nums.length >= 2) return nums[0] * 12 + nums[1];
  if (!nums.length) return NaN;
  // "5" alone is still being typed; "6'" means six feet.
  return /['’f]/.test(text) && nums[0] < 8 ? nums[0] * 12 : nums[0];
}
function inchesToFtIn(inches: number) {
  const ft = Math.floor(inches / 12);
  const rem = Math.round(inches - ft * 12);
  return `${ft}'${rem}"`;
}

// ── Generating screen ─────────────────────────────────────────────────
function GeneratingScreen({
  steps, saveDone,
}: {
  steps: string[];
  saveDone: boolean;
}) {
  const [doneCount, setDoneCount] = useState(0);

  useEffect(() => {
    // Walk through every step except the final one on a fixed cadence;
    // the final step only flips green once the actual save resolves so the
    // user sees the checklist genuinely waiting on the network call.
    if (doneCount >= steps.length - 1) return;
    const t = setTimeout(() => setDoneCount(c => c + 1), 450);
    return () => clearTimeout(t);
  }, [doneCount, steps.length]);

  useEffect(() => {
    if (saveDone && doneCount < steps.length) {
      // Fast-forward to fully done once persistence is confirmed.
      setDoneCount(steps.length);
    }
  }, [saveDone, doneCount, steps.length]);

  const pct = steps.length > 0 ? doneCount / steps.length : 1;
  const size = 180;
  const stroke = 8;
  const r = (size - stroke) / 2;
  const circ = 2 * Math.PI * r;
  const dash = circ * Math.min(1, pct);

  return (
    <div style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: 24, gap: 28 }} data-testid="screen-onboarding-generating">
      <div style={{ position: "relative", width: size, height: size }}>
        <svg width={size} height={size} style={{ transform: "rotate(-90deg)" }}>
          <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={D.border2} strokeWidth={stroke} />
          <circle
            cx={size / 2} cy={size / 2} r={r}
            fill="none" stroke={D.volt} strokeWidth={stroke}
            strokeLinecap="round"
            strokeDasharray={circ}
            strokeDashoffset={circ - dash}
            style={{ filter: `drop-shadow(0 0 10px ${D.volt})`, transition: "stroke-dashoffset 0.4s ease" }}
          />
        </svg>
        <div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center" }}>
          <div style={{ fontFamily: D.disp, fontSize: 56, color: D.volt, lineHeight: 1 }}>
            {Math.round(pct * 100)}
          </div>
          <div style={{ color: D.soft, fontSize: 11, letterSpacing: 2, textTransform: "uppercase" }}>building</div>
        </div>
      </div>
      <div style={{ width: "100%", maxWidth: 360, display: "flex", flexDirection: "column", gap: 8 }}>
        {steps.map((s, i) => {
          const done = i < doneCount;
          const active = i === doneCount;
          return (
            <div
              key={s}
              data-testid={`row-onboarding-generate-${i}`}
              style={{
                display: "flex", alignItems: "center", gap: 12,
                padding: "10px 12px",
                background: done || active ? D.card : "transparent",
                border: `1px solid ${active ? D.volt : D.border}`,
                color: done ? D.white : active ? D.off : D.muted,
                fontSize: 13,
                opacity: active || done ? 1 : 0.55,
                transition: "all 0.25s ease",
                borderRadius: 6,
              }}
            >
              {done ? (
                <Check size={14} color={D.volt} />
              ) : active ? (
                <Loader2 size={14} color={D.volt} style={{ animation: "voltSpin 1s linear infinite" }} />
              ) : (
                <span style={{ width: 14, height: 14, border: `1px solid ${D.border2}`, borderRadius: "50%", flexShrink: 0 }} />
              )}
              <span style={{ flex: 1 }}>{s}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ── State + step engine ───────────────────────────────────────────────
type Phase = "core" | "bridge" | "deep" | "generating" | "error";

interface FormState {
  // core
  name: string;
  sex: "male" | "female" | "";
  units: "imperial" | "metric";
  age: number;
  heightInches: number;
  weightLb: number;
  goal: string;
  /** Optional secondary goal (canonical key); "" = none. */
  secondaryGoal: string;
  // pathway extras
  weddingEventDate: string;
  postpartumStartDate: string;
  isBreastfeeding: boolean;
  dueDate: string;
  // experience + schedule
  experience: string;
  daysPerWeek: number;
  sessionLength: number;
  equipment: string[];
  injuries: string[];
  diet: string[];
  // deep
  sport: string[];
  sleepHours: number;
  sleepQuality: string;
  stress: string;
  occupation: string;
  jobActivity: string;
  limiters: string[];
  physiquePriorities: string[];
  bodyFatPercent: number;
  targetBodyFat: number;
  targetWeightLb: number;
  targetTimelineWeeks: number;
  cardioFrequency: number;
  cardioModalities: string[];
  trainingTime: string;
  supplements: string[];
  motivation: string;
  coachStyle: string;
  recoveryTools: string[];
  // Task #415 — Healthspan KPI capture (only used when goal=longevity).
  // These become the personal target lines on the trajectory dashboard,
  // overriding the static longevity-optimal defaults.
  healthspanTargetVo2max: number;
  healthspanTargetApoB: number;
  // Skin / appearance preference chosen during onboarding.
  skinPreference: SkinId;
}

const DEFAULTS: FormState = {
  name: "",
  sex: "",
  units: "imperial",
  age: 30,
  heightInches: 68,
  weightLb: 165,
  goal: "",
  secondaryGoal: "",
  weddingEventDate: "",
  postpartumStartDate: "",
  isBreastfeeding: true,
  dueDate: "",
  experience: "",
  daysPerWeek: 4,
  sessionLength: 60,
  equipment: [],
  injuries: [],
  diet: [],
  sport: [],
  sleepHours: 7,
  sleepQuality: "",
  stress: "",
  occupation: "",
  jobActivity: "",
  limiters: [],
  physiquePriorities: [],
  bodyFatPercent: 20,
  targetBodyFat: 15,
  targetWeightLb: 160,
  healthspanTargetVo2max: 0,
  healthspanTargetApoB: 0,
  targetTimelineWeeks: 16,
  cardioFrequency: 2,
  cardioModalities: [],
  trainingTime: "",
  supplements: [],
  motivation: "",
  coachStyle: "",
  recoveryTools: [],
  skinPreference: "signature" as SkinId,
};

function coreAlreadySaved(p: VoltOnboardingProfile | null): boolean {
  if (!p || p.onboardingCompleted) return false;
  return !!(p.name && p.sex && p.age && (p.goalType || p.pathway) && p.trainingExperience && p.daysPerWeek && p.equipment?.length);
}

function fromExisting(p: VoltOnboardingProfile | null): FormState {
  if (!p) return { ...DEFAULTS };
  return {
    ...DEFAULTS,
    name: p.name || "",
    sex: (p.sex as "male" | "female") || "",
    age: p.age ?? DEFAULTS.age,
    heightInches: p.heightInches ?? DEFAULTS.heightInches,
    weightLb: p.currentWeightLb ?? DEFAULTS.weightLb,
    goal: p.goalType || (p.pathway && pathwayToGoal(p.pathway)) || "",
    // The secondary goal in force, as Profile shows it (redo onboarding).
    secondaryGoal: secondaryGoalOf(p) ?? "",
    weddingEventDate: p.weddingEventDate || "",
    postpartumStartDate: p.postpartumStartDate || "",
    isBreastfeeding: p.isBreastfeeding ?? true,
    dueDate: p.dueDate || "",
    experience: p.trainingExperience || "",
    daysPerWeek: p.daysPerWeek ?? DEFAULTS.daysPerWeek,
    sessionLength: p.sessionLengthMinutes ?? DEFAULTS.sessionLength,
    equipment: p.equipment ?? [],
    injuries: p.injuries ?? [],
    diet: p.dietaryPrefs ?? [],
    sport: p.sport ?? [],
    sleepHours: p.typicalSleepHours ?? DEFAULTS.sleepHours,
    sleepQuality: p.sleepQuality || "",
    stress: p.stressLevelOnboarding || "",
    occupation: p.occupation || "",
    jobActivity: p.jobActivity || "",
    limiters: p.limiters ?? [],
    physiquePriorities: p.physiquePriorities ?? [],
    bodyFatPercent: p.bodyFatPercent ?? DEFAULTS.bodyFatPercent,
    targetBodyFat: p.targetBodyFatPercent ?? DEFAULTS.targetBodyFat,
    targetWeightLb: p.targetWeightLb ?? DEFAULTS.targetWeightLb,
    healthspanTargetVo2max: (p as { healthspanTargetVo2max?: number | null }).healthspanTargetVo2max ?? DEFAULTS.healthspanTargetVo2max,
    healthspanTargetApoB: (p as { healthspanTargetApoB?: number | null }).healthspanTargetApoB ?? DEFAULTS.healthspanTargetApoB,
    targetTimelineWeeks: p.targetTimelineWeeks ?? DEFAULTS.targetTimelineWeeks,
    cardioFrequency: p.cardioFrequency ?? DEFAULTS.cardioFrequency,
    cardioModalities: p.cardioModalities ?? [],
    trainingTime: p.trainingTime || "",
    supplements: p.supplements ?? [],
    motivation: p.motivationStyle || "",
    coachStyle: p.coachStyle || "",
    recoveryTools: p.recoveryTools ?? [],
  };
}

function pathwayToGoal(p: PathwayKey): string {
  switch (p) {
    case "fatLoss": return "lose_fat";
    case "hypertrophy": return "gain_muscle";
    case "recomp": return "recomp";
    case "wedding": return "wedding";
    case "postpartum": return "postpartum";
    case "intrapartum": return "prenatal";
    case "rehab": return "rehab";
    case "healthspan": return "longevity";
  }
}

function toggleArrayValue(arr: string[], v: string, cap?: number): string[] {
  if (arr.includes(v)) return arr.filter(x => x !== v);
  if (cap && arr.length >= cap) return arr;
  return [...arr, v];
}

// ── Component ─────────────────────────────────────────────────────────
export default function VoltOnboarding({ existingProfile }: Props) {
  const { toast } = useToast();
  const [, setLocation] = useLocation();
  // Resume at the bridge when the core answers were already saved (the
  // partial save fires on reaching the bridge). Without this, closing the
  // app on the "core profile complete" screen restarted onboarding at
  // step 1 on the next open.
  const [phase, setPhase] = useState<Phase>(() => (coreAlreadySaved(existingProfile) ? "bridge" : "core"));
  const [coreStep, setCoreStep] = useState(0);
  const [deepStep, setDeepStep] = useState(0);
  const { user: authUser } = useAuth();
  const [form, setForm] = useState<FormState>(() => fromExisting(existingProfile));
  const [saveError, setSaveError] = useState<string | null>(null);
  const generatingPathRef = useRef<"core" | "deep">("core");

  // Local draft so a refresh mid-onboarding keeps unsaved answers. Keyed
  // per account: the old global key leaked one person's answers (name,
  // injuries, body stats) into the next account signed in on the device.
  const draftKey = authUser?.id ? `volt-onboarding-draft:${authUser.id}` : null;
  const [draftHydrated, setDraftHydrated] = useState(false);
  useEffect(() => {
    if (!draftKey || draftHydrated) return;
    try {
      localStorage.removeItem("volt-onboarding-draft");
      const raw = localStorage.getItem(draftKey);
      const parsed = raw ? (JSON.parse(raw) as Partial<FormState>) : null;
      setForm(prev => {
        const next = { ...prev };
        if (parsed && typeof parsed === "object") {
          // Fill gaps only — never blank out a value with an empty draft field.
          for (const [k, v] of Object.entries(parsed)) {
            const empty = v === "" || v == null || (Array.isArray(v) && v.length === 0);
            if (!empty) (next as Record<string, unknown>)[k] = v;
          }
        }
        // Sign-up already asked for a first name — don't ask twice.
        if (!next.name && authUser?.firstName) next.name = authUser.firstName;
        return next;
      });
    } catch { /* corrupt draft / private mode → ignore */ }
    setDraftHydrated(true);
  }, [draftKey, draftHydrated, authUser?.firstName]);

  useEffect(() => {
    if (!draftKey || !draftHydrated) return;
    try {
      localStorage.setItem(draftKey, JSON.stringify(form));
    } catch { /* quota / private mode → ignore */ }
  }, [form, draftKey, draftHydrated]);

  // Build the dynamic core step list. Pathway extras are slotted in after
  // the goal step (index 3) when the chosen goal maps to a pathway needing
  // extra capture.
  const pathwayExtraNeeded = useMemo(() => {
    const p = GOAL_TO_PATHWAY[form.goal];
    return p === "wedding" || p === "postpartum" || p === "intrapartum";
  }, [form.goal]);

  // Secondary goal (P3, Session A 2026-12-26): optional, after the schedule
  // step so the dose it states uses the days she just gave. Not offered on a
  // clinical pathway or return to activity (`onboardingSecondaryPrimary`).
  const secondaryOffered = onboardingSecondaryPrimary(form.goal, GOAL_TO_PATHWAY[form.goal]) !== null;

  const coreSteps = useMemo(() => {
    const steps: string[] = ["name", "sex", "body", "goal"];
    // The pathway-detail step goes right after the goal step.
    if (pathwayExtraNeeded) steps.push("pathway-detail");
    steps.push("experience", "schedule");
    if (secondaryOffered) steps.push("secondary-goal");
    steps.push("equipment", "injuries", "diet", "skin");
    return steps as readonly string[];
  }, [pathwayExtraNeeded, secondaryOffered]);

  const totalCore = coreSteps.length;
  const currentCoreKey = coreSteps[coreStep];

  // Per-step validation gating (coreOK / deepOK from spec).
  const coreOK = (key: string): boolean => {
    switch (key) {
      case "name": return form.name.trim().length > 0;
      case "sex": return form.sex === "male" || form.sex === "female";
      case "body": return form.age >= MIN_AGE && form.heightInches > 0 && form.weightLb > 0;
      case "goal": return form.goal.length > 0;
      case "pathway-detail": {
        const p = GOAL_TO_PATHWAY[form.goal];
        if (p === "wedding") return !!form.weddingEventDate;
        if (p === "postpartum") return !!form.postpartumStartDate;
        if (p === "intrapartum") return !!form.dueDate;
        return true;
      }
      case "experience": return form.experience.length > 0;
      case "schedule": return form.daysPerWeek >= 1 && form.sessionLength >= 15;
      case "secondary-goal": return true; // optional; None is a choice
      case "equipment": return form.equipment.length > 0;
      case "injuries": return true; // skippable
      case "diet": return true;     // skippable
      case "skin": return true;     // always valid — volt is the default
      default: return true;
    }
  };

  const deepKeys = [
    "sport", "sleep", "stress", "limiters", "physique",
    "body-comp", "cardio", "training-time", "supplements",
    "motivation", "coach-style", "recovery-tools",
  ] as const;
  const deepStepKey = deepKeys[deepStep];

  const deepOK = (key: string): boolean => {
    // Most deep questions are skippable; only motivation forward requires a pick
    // because the spec drops the "Skip this question" link starting at motivation.
    switch (key) {
      case "motivation": return form.motivation.length > 0;
      case "coach-style": return form.coachStyle.length > 0;
      default: return true;
    }
  };

  const update = (patch: Partial<FormState>) => setForm(prev => ({ ...prev, ...patch }));

  // ── Mutations ──────────────────────────────────────────────────────
  const finalize = useMutation({
    mutationFn: async (path: "core" | "deep") => {
      const pathway = GOAL_TO_PATHWAY[form.goal] ?? null;
      const goalType = GOAL_TO_GOAL_TYPE[form.goal] ?? "maintain";
      const activityLevel = form.jobActivity
        ? JOB_TO_ACTIVITY_LEVEL[form.jobActivity]
        : "moderately_active";

      // 1) Compute macros via the existing engine.
      let macroResult: {
        calories: number; proteinG: number; carbsG: number; fatG: number;
        recommendedProgramId: number | null;
      } | null = null;
      try {
        const macroRes = await apiRequest("POST", "/api/profile/calculate-macros", {
          sex: form.sex,
          age: Math.max(MIN_AGE, Math.min(100, Math.round(form.age))),
          heightInches: form.heightInches,
          currentWeightLb: form.weightLb,
          bodyFatPercent: path === "deep" && form.bodyFatPercent > 0 ? form.bodyFatPercent : undefined,
          activityLevel,
          goalType,
          targetWeightLb: path === "deep" && form.targetWeightLb > 0 ? form.targetWeightLb : undefined,
          aggressiveness: 3,
          equipment: form.equipment,
          daysPerWeek: form.daysPerWeek,
          trainingExperience: form.experience || undefined,
          pathway: GOAL_TO_PATHWAY[form.goal] ?? null,
          trainingGoal: ONBOARDING_GOAL_TO_TRAINING_GOAL[form.goal] ?? null,
        });
        macroResult = await macroRes.json();
      } catch (err) {
        // Macro calc failure isn't fatal — onboarding still completes; the
        // calorie engine will fill in defaults the next time the user opens
        // their nutrition page. Surface a non-blocking warning.
        console.warn("[volt-onboarding] macro calc failed:", err);
      }

      // 2) Persist the full profile + onboardingCompleted=true.
      const payload: Record<string, unknown> = {
        name: form.name.trim(),
        sex: form.sex,
        age: Math.round(form.age),
        heightInches: form.heightInches,
        currentWeightLb: form.weightLb,
        activityLevel,
        goalType,
        trainingGoal: ONBOARDING_GOAL_TO_TRAINING_GOAL[form.goal] ?? null,
        // Left out when the step wasn't offered (undefined is dropped by JSON).
        secondaryGoal: onboardingSecondaryGoalWrite(form.goal, pathway, form.secondaryGoal),
        pathway,
        trainingExperience: form.experience || null,
        daysPerWeek: form.daysPerWeek,
        sessionLengthMinutes: form.sessionLength,
        equipment: form.equipment.length ? form.equipment : null,
        injuries: form.injuries.length ? form.injuries : null,
        dietaryPrefs: form.diet.length ? form.diet : null,
        onboardingCompleted: true,
        startingWeightLb: form.weightLb,
        // Pathway-specific anchors only forwarded when relevant
        weddingEventDate: pathway === "wedding" && form.weddingEventDate ? form.weddingEventDate : null,
        postpartumStartDate: pathway === "postpartum" && form.postpartumStartDate ? form.postpartumStartDate : null,
        isBreastfeeding: pathway === "postpartum" ? form.isBreastfeeding : null,
        dueDate: pathway === "intrapartum" && form.dueDate ? form.dueDate : null,
        // Task #415 — only persist when athlete is on the healthspan
        // pathway and supplied a positive value; otherwise leave the
        // column null so the dashboard falls back to the static target.
        healthspanTargetVo2max: pathway === "healthspan" && form.healthspanTargetVo2max > 0 ? form.healthspanTargetVo2max : null,
        healthspanTargetApoB: pathway === "healthspan" && form.healthspanTargetApoB > 0 ? form.healthspanTargetApoB : null,
      };

      if (macroResult) {
        payload.recommendedCalories = macroResult.calories;
        payload.recommendedProteinG = macroResult.proteinG;
        payload.recommendedCarbsG = macroResult.carbsG;
        payload.recommendedFatG = macroResult.fatG;
        payload.recommendedProgramId = macroResult.recommendedProgramId;
      }

      if (path === "deep") {
        Object.assign(payload, {
          bodyFatPercent: form.bodyFatPercent > 0 ? form.bodyFatPercent : null,
          startingBodyFatPercent: form.bodyFatPercent > 0 ? form.bodyFatPercent : null,
          targetBodyFatPercent: form.targetBodyFat > 0 ? form.targetBodyFat : null,
          targetWeightLb: form.targetWeightLb > 0 ? form.targetWeightLb : null,
          targetTimelineWeeks: form.targetTimelineWeeks > 0 ? form.targetTimelineWeeks : null,
          sport: form.sport.length ? form.sport : null,
          typicalSleepHours: form.sleepHours,
          sleepQuality: form.sleepQuality || null,
          stressLevelOnboarding: form.stress || null,
          occupation: form.occupation || null,
          jobActivity: form.jobActivity || null,
          limiters: form.limiters.length ? form.limiters : null,
          physiquePriorities: form.physiquePriorities.length ? form.physiquePriorities : null,
          cardioFrequency: form.cardioFrequency,
          cardioModalities: form.cardioModalities.length ? form.cardioModalities : null,
          trainingTime: form.trainingTime || null,
          supplements: form.supplements.length ? form.supplements : null,
          motivationStyle: form.motivation || null,
          coachStyle: form.coachStyle || null,
          recoveryTools: form.recoveryTools.length ? form.recoveryTools : null,
        });
      }

      const res = await apiRequest("POST", "/api/profile", payload);
      const result = await res.json();
      // Persist skin choice to preferences so SkinProvider picks it up on next load.
      await apiRequest("PATCH", "/api/me/preferences", {
        skinPreference: form.skinPreference,
        // The unit switch on the body step is her choice for the whole app.
        unitWeight: form.units === "metric" ? "kg" : "lb",
        unitDistance: form.units === "metric" ? "km" : "mi",
      });
      track("setup_done");
      return result;
    },
    onSuccess: () => {
      try { if (draftKey) localStorage.removeItem(draftKey); } catch { /* ignore */ }
      queryClient.invalidateQueries({ queryKey: ["/api/profile"] });
      queryClient.invalidateQueries({ queryKey: ["/api/me/preferences"] });
      const skinLabel = SKINS.find(s => s.id === form.skinPreference)?.label ?? "Aithōs";
      toast({ title: "Profile ready", description: `Welcome. Your look: ${skinLabel}.` });
      // Defer navigation slightly so the user sees the final checklist tick
      // turn green before the dashboard mounts.
      // The move must outlive this component: the profile refetch above
      // unmounts setup (Profile shows the dashboard once onboarding is
      // complete), so clearing it on unmount would leave her on /profile. It
      // moves her only if she is still there, so a page she reached in the
      // meantime (an invite App opened) is kept (2027-01-02).
      setTimeout(() => { if (/\/profile\/?$/.test(window.location.pathname)) setLocation("/"); }, 600);
    },
    onError: (err: Error) => {
      setSaveError(friendlyError(err));
      setPhase("error");
    },
  });

  // Partial save when reaching the bridge screen (preserves core data
  // across a refresh during deep profile).
  const partialSave = useMutation({
    mutationFn: async () => {
      const pathway = GOAL_TO_PATHWAY[form.goal] ?? null;
      const goalType = GOAL_TO_GOAL_TYPE[form.goal] ?? "maintain";
      const payload = {
        name: form.name.trim(),
        sex: form.sex,
        age: Math.round(form.age),
        heightInches: form.heightInches,
        currentWeightLb: form.weightLb,
        goalType,
        trainingGoal: ONBOARDING_GOAL_TO_TRAINING_GOAL[form.goal] ?? null,
        secondaryGoal: onboardingSecondaryGoalWrite(form.goal, pathway, form.secondaryGoal),
        pathway,
        trainingExperience: form.experience || null,
        daysPerWeek: form.daysPerWeek,
        sessionLengthMinutes: form.sessionLength,
        equipment: form.equipment.length ? form.equipment : null,
        injuries: form.injuries.length ? form.injuries : null,
        dietaryPrefs: form.diet.length ? form.diet : null,
        onboardingCompleted: false,
        weddingEventDate: pathway === "wedding" && form.weddingEventDate ? form.weddingEventDate : null,
        postpartumStartDate: pathway === "postpartum" && form.postpartumStartDate ? form.postpartumStartDate : null,
        isBreastfeeding: pathway === "postpartum" ? form.isBreastfeeding : null,
        dueDate: pathway === "intrapartum" && form.dueDate ? form.dueDate : null,
      };
      const res = await apiRequest("POST", "/api/profile", payload);
      return res.json();
    },
    onError: () => { /* swallow — partial save is best-effort */ },
  });

  // ── Navigation ─────────────────────────────────────────────────────
  const handleCoreContinue = () => {
    if (!coreOK(currentCoreKey)) return;
    if (coreStep + 1 < totalCore) {
      setCoreStep(coreStep + 1);
    } else {
      partialSave.mutate();
      setPhase("bridge");
    }
  };

  const handleCoreBack = () => {
    if (coreStep === 0) return;
    setCoreStep(coreStep - 1);
  };

  const handleCoreSkip = () => {
    if (currentCoreKey === "injuries" || currentCoreKey === "diet" || currentCoreKey === "skin") {
      if (coreStep + 1 < totalCore) setCoreStep(coreStep + 1);
      else { partialSave.mutate(); setPhase("bridge"); }
    }
  };

  const handleDeepContinue = () => {
    if (!deepOK(deepStepKey)) return;
    if (deepStep + 1 < deepKeys.length) {
      setDeepStep(deepStep + 1);
    } else {
      generatingPathRef.current = "deep";
      setPhase("generating");
      finalize.mutate("deep");
    }
  };

  const handleDeepBack = () => {
    if (deepStep === 0) {
      setPhase("bridge");
    } else {
      setDeepStep(deepStep - 1);
    }
  };

  const handleDeepSkip = () => {
    // Spec: skip link disappears starting at motivation.
    const currentIdx = deepStep;
    const motivationIdx = deepKeys.indexOf("motivation");
    if (currentIdx >= motivationIdx) return;
    if (currentIdx + 1 < deepKeys.length) setDeepStep(currentIdx + 1);
  };

  const startDeep = () => {
    setDeepStep(0);
    setPhase("deep");
  };

  const skipDeep = () => {
    generatingPathRef.current = "core";
    setPhase("generating");
    finalize.mutate("core");
  };

  // Accent color toggles teal during the deep-profile phase per spec.
  const accent = D.volt;

  // ── Render ─────────────────────────────────────────────────────────
  if (phase === "generating") {
    const gens = generatingPathRef.current === "deep" ? GENERATING_DEEP : GENERATING_CORE;
    return (
      <Shell>
        <ProgressBar pct={100} accent={D.volt} />
        <GeneratingScreen steps={gens} saveDone={finalize.isSuccess} />
      </Shell>
    );
  }

  if (phase === "error") {
    return (
      <Shell>
        <div style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: 24, gap: 16 }}>
          <AlertTriangle size={32} color={D.red} />
          <h2 style={{ fontFamily: D.disp, fontSize: 28, color: D.white, margin: 0 }}>Couldn't save</h2>
          <p style={{ color: D.soft, fontSize: 14, textAlign: "center", maxWidth: 320 }} data-testid="text-onboarding-error">
            {saveError ?? "Something went wrong saving your profile."}
          </p>
          <div style={{ display: "flex", gap: 10 }}>
            <button
              type="button"
              onClick={() => {
                setSaveError(null);
                setPhase("generating");
                finalize.mutate(generatingPathRef.current);
              }}
              data-testid="button-onboarding-retry"
              style={primaryBtnStyle(D.volt)}
            >
              Try again
            </button>
            <button
              type="button"
              onClick={() => {
                setSaveError(null);
                setPhase(generatingPathRef.current === "deep" ? "deep" : "bridge");
              }}
              data-testid="button-onboarding-edit"
              style={secondaryBtnStyle()}
            >
              Edit answers
            </button>
          </div>
        </div>
      </Shell>
    );
  }

  if (phase === "bridge") {
    return (
      <Shell>
        <ProgressBar pct={50} accent={D.volt} />
        <BridgeScreen
          form={form}
          onStartDeep={startDeep}
          onSkip={skipDeep}
        />
      </Shell>
    );
  }

  // Core or Deep
  const isCore = phase === "core";
  const stepIdx = isCore ? coreStep : deepStep;
  const stepTotal = isCore ? totalCore : deepKeys.length;
  const overallPct = isCore
    ? ((stepIdx + 1) / stepTotal) * 50
    : 50 + ((stepIdx + 1) / stepTotal) * 50;

  return (
    <Shell>
      <ProgressBar pct={overallPct} accent={accent} />
      <div style={{ flex: 1, display: "flex", flexDirection: "column", maxWidth: 480, width: "100%", margin: "0 auto", padding: "20px 20px 32px", boxSizing: "border-box" }}>
        {/* Header pill (Deep Profile badge during deep phase) */}
        {!isCore && (
          <div style={{ marginBottom: 16 }}>
            <span
              style={{
                display: "inline-flex", alignItems: "center", gap: 6,
                padding: "4px 12px", background: tint(D.volt, 14),
                border: `1px solid ${tint(D.volt, 40)}`,
                color: D.volt, fontSize: 10, letterSpacing: 1.6, textTransform: "uppercase", fontWeight: 700,
                borderRadius: 999,
              }}
              data-testid="badge-deep-profile"
            >
              <Sparkles size={12} /> Deep Profile
            </span>
          </div>
        )}

        <div style={{ color: D.soft, fontSize: 11, letterSpacing: 1.5, textTransform: "uppercase", fontWeight: 700, marginBottom: 4 }} data-testid="text-onboarding-step-counter">
          Step {stepIdx + 1} of {stepTotal}
        </div>

        {isCore && renderCore({ key: currentCoreKey, form, update, accent })}
        {!isCore && renderDeep({ key: deepStepKey, form, update, accent })}
      </div>

      {/* Footer controls */}
      <div style={{
        position: "sticky", bottom: 0,
        background: D.bg,
        padding: "12px 20px 20px",
        display: "flex", flexDirection: "column", gap: 10,
        borderTop: `1px solid ${D.border}`,
      }}>
        {isCore && (currentCoreKey === "injuries" || currentCoreKey === "diet" || currentCoreKey === "skin") && (
          <button
            type="button"
            onClick={handleCoreSkip}
            data-testid="button-onboarding-skip"
            style={textBtnStyle()}
          >
            Skip this step
          </button>
        )}
        {!isCore && deepStep < deepKeys.indexOf("motivation") && (
          <button
            type="button"
            onClick={handleDeepSkip}
            data-testid="button-onboarding-skip"
            style={textBtnStyle()}
          >
            Skip this question
          </button>
        )}
        <div style={{ display: "flex", gap: 10 }}>
          <button
            type="button"
            onClick={isCore ? handleCoreBack : handleDeepBack}
            disabled={isCore && coreStep === 0}
            data-testid="button-onboarding-back"
            style={{
              ...secondaryBtnStyle(),
              opacity: isCore && coreStep === 0 ? 0.4 : 1,
              cursor: isCore && coreStep === 0 ? "not-allowed" : "pointer",
            }}
          >
            <ChevronLeft size={16} /> Back
          </button>
          <button
            type="button"
            onClick={isCore ? handleCoreContinue : handleDeepContinue}
            disabled={isCore ? !coreOK(currentCoreKey) : !deepOK(deepStepKey)}
            data-testid="button-onboarding-continue"
            style={primaryBtnStyle(accent, isCore ? !coreOK(currentCoreKey) : !deepOK(deepStepKey))}
          >
            Continue <ChevronRight size={16} />
          </button>
        </div>
      </div>
    </Shell>
  );
}

const GENERATING_CORE = [
  "Calculating your daily calories",
  "Selecting your starter program",
  "Mapping equipment to exercises",
  "Reviewing your injury list",
  "Building your weekly schedule",
  "Locking in your profile",
];
const GENERATING_DEEP = [
  "Calibrating calories from sleep + stress",
  "Personalizing macros for your sport",
  "Selecting your starter program",
  "Mapping equipment to exercises",
  "Adjusting volume for your limiters",
  "Targeting your physique priorities",
  "Designing your cardio split",
  "Tuning AI coach voice",
  "Loading recovery routines",
  "Locking in your profile",
];

function primaryBtnStyle(accent: string, disabled = false): CSSProperties {
  return {
    flex: 1,
    padding: "16px 20px",
    background: disabled ? D.card2 : accent,
    color: disabled ? D.muted : "#000",
    border: "none",
    fontSize: 14,
    fontWeight: 800,
    letterSpacing: 0.5,
    textTransform: "uppercase",
    cursor: disabled ? "not-allowed" : "pointer",
    fontFamily: D.sans,
    boxShadow: disabled ? "none" : `0 0 16px ${accent}66`,
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    borderRadius: 4,
  };
}
function secondaryBtnStyle(): CSSProperties {
  return {
    padding: "16px 18px",
    background: "transparent",
    color: D.off,
    border: `1px solid ${D.border2}`,
    fontSize: 13,
    fontWeight: 600,
    fontFamily: D.sans,
    cursor: "pointer",
    display: "inline-flex",
    alignItems: "center",
    gap: 4,
    borderRadius: 4,
  };
}
function textBtnStyle(): CSSProperties {
  return {
    background: "transparent",
    color: D.soft,
    border: "none",
    fontSize: 12,
    fontFamily: D.sans,
    cursor: "pointer",
    textDecoration: "underline",
    padding: 4,
    alignSelf: "center",
  };
}

// ── Step renderers ────────────────────────────────────────────────────
function renderCore({
  key, form, update, accent,
}: {
  key: string;
  form: FormState;
  update: (p: Partial<FormState>) => void;
  accent: string;
}) {
  switch (key) {
    case "name":
      return (
        <>
          <StepHeader eyebrow="Let's begin" title="What should we call you?" subtitle="Your first name is fine." />
          <TextInput
            value={form.name}
            onChange={v => update({ name: v })}
            placeholder="First name"
            testId="input-onboarding-name"
          />
        </>
      );
    case "sex":
      return (
        <>
          <StepHeader eyebrow="About you" title="Biological sex" subtitle="Used to calculate calories, macros, and load defaults." />
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <SelectCard
              active={form.sex === "male"}
              onClick={() => update({ sex: "male" })}
              icon={User}
              title="Male"
              accent={accent}
              testId="card-onboarding-sex-male"
            />
            <SelectCard
              active={form.sex === "female"}
              onClick={() => update({ sex: "female" })}
              icon={User}
              title="Female"
              accent={accent}
              testId="card-onboarding-sex-female"
            />
          </div>
        </>
      );
    case "body":
      return <BodyStep form={form} update={update} accent={accent} />;
    case "goal":
      return (
        <>
          <StepHeader eyebrow="Why are you here?" title="Pick your primary goal" subtitle="Don't overthink it. You can change this later." />
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {GOALS.map(g => (
              <SelectCard
                key={g.id}
                active={form.goal === g.id}
                onClick={() => update({ goal: g.id })}
                icon={g.icon}
                title={g.label}
                subtitle={g.desc}
                accent={accent}
                testId={`card-onboarding-goal-${g.id}`}
              />
            ))}
          </div>
        </>
      );
    case "pathway-detail":
      return <PathwayDetailStep form={form} update={update} accent={accent} />;
    case "experience":
      return (
        <>
          <StepHeader eyebrow="Your background" title="Training experience" />
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            {EXPERIENCE.map(e => (
              <SelectCard
                key={e.id}
                active={form.experience === e.id}
                onClick={() => update({ experience: e.id })}
                icon={Activity}
                title={e.label}
                subtitle={e.desc}
                accent={accent}
                testId={`card-onboarding-experience-${e.id}`}
              />
            ))}
          </div>
        </>
      );
    case "schedule":
      return <ScheduleStep form={form} update={update} accent={accent} />;
    case "secondary-goal":
      return <SecondaryGoalStep form={form} update={update} accent={accent} />;
    case "equipment":
      return <EquipmentStep form={form} update={update} accent={accent} />;
    case "injuries":
      return (
        <>
          <StepHeader eyebrow="Stay safe" title="Any injuries or pain points?" subtitle="We'll route around them when programming." />
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            {INJURIES.map(i => (
              <Chip
                key={i}
                active={form.injuries.includes(i)}
                onClick={() => update({ injuries: toggleArrayValue(form.injuries, i) })}
                label={i}
                accent={accent}
                danger={i !== "None"}
                testId={`chip-onboarding-injury-${slug(i)}`}
              />
            ))}
          </div>
        </>
      );
    case "diet":
      return (
        <>
          <StepHeader eyebrow="Nutrition" title="Diet preferences" subtitle="Pick all that fit. We'll honor restrictions." />
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            {DIETS.map(d => (
              <Chip
                key={d}
                active={form.diet.includes(d)}
                onClick={() => update({ diet: toggleArrayValue(form.diet, d) })}
                label={d}
                accent={accent}
                testId={`chip-onboarding-diet-${slug(d)}`}
              />
            ))}
          </div>
        </>
      );
    case "skin":
      return (
        <>
          <StepHeader
            eyebrow="Personalize"
            title="Choose your look"
            subtitle="Pick the visual style that fits you. You can switch anytime in your profile."
          />
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
            {SKINS.map(skin => {
              const active = form.skinPreference === skin.id;
              // Each card previews its own skin, so its text follows that
              // skin's surface, not the currently applied one (which made
              // the Clinic card dark-on-dark).
              const hex = skin.preview.surface.replace("#", "");
              const lum = (0.299 * parseInt(hex.slice(0, 2), 16) + 0.587 * parseInt(hex.slice(2, 4), 16) + 0.114 * parseInt(hex.slice(4, 6), 16)) / 255;
              const ink = lum > 0.6 ? "#16181C" : "#F3F1EC";
              const inkSoft = lum > 0.6 ? "rgba(22,24,28,0.62)" : "rgba(243,241,236,0.62)";
              return (
                <button
                  key={skin.id}
                  data-testid={`card-onboarding-skin-${skin.id}`}
                  onClick={() => {
                    update({ skinPreference: skin.id });
                    applySkin(skin.id);
                  }}
                  style={{
                    background: skin.preview.surface,
                    border: `2px solid ${active ? skin.preview.accent : lum > 0.6 ? "rgba(0,0,0,0.10)" : "rgba(255,255,255,0.10)"}`,
                    borderRadius: 14,
                    padding: 16,
                    cursor: "pointer",
                    textAlign: "left",
                    transition: "border-color 0.15s",
                    display: "flex",
                    flexDirection: "column",
                    gap: 10,
                  }}
                >
                  {/* color swatch */}
                  <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                    <div style={{
                      width: 28, height: 28, borderRadius: "50%",
                      background: skin.preview.bg,
                      border: "2px solid rgba(255,255,255,0.12)",
                    }} />
                    <div style={{
                      width: 28, height: 28, borderRadius: "50%",
                      background: skin.preview.accent,
                    }} />
                  </div>
                  <div>
                    <div style={{
                      color: ink,
                      fontSize: 14, fontWeight: 700,
                      fontFamily: D.sans, letterSpacing: 0.2,
                    }}>{skin.label}</div>
                    <div style={{ color: inkSoft, fontSize: 11, marginTop: 3, fontFamily: D.sans, lineHeight: 1.4 }}>
                      {skin.description}
                    </div>
                  </div>
                  {active && (
                    <div style={{
                      alignSelf: "flex-start",
                      background: skin.preview.accent,
                      color: "#fff",
                      fontSize: 9,
                      fontWeight: 700,
                      letterSpacing: 1.2,
                      textTransform: "uppercase",
                      padding: "3px 8px",
                      borderRadius: 20,
                      fontFamily: D.sans,
                    }}>Active</div>
                  )}
                </button>
              );
            })}
          </div>
        </>
      );
    default:
      return null;
  }
}

function renderDeep({
  key, form, update, accent,
}: {
  key: string;
  form: FormState;
  update: (p: Partial<FormState>) => void;
  accent: string;
}) {
  switch (key) {
    case "sport":
      return (
        <>
          <StepHeader eyebrow="Your sport" title="Anything you train for?" subtitle="Pick up to 3." accent={accent} />
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            {SPORTS.map(s => {
              const active = form.sport.includes(s);
              return (
                <Chip
                  key={s}
                  active={active}
                  onClick={() => update({ sport: toggleArrayValue(form.sport, s, 3) })}
                  label={s}
                  accent={accent}
                  testId={`chip-onboarding-sport-${slug(s)}`}
                  disabled={!active && form.sport.length >= 3}
                />
              );
            })}
          </div>
          <p style={{ color: D.muted, fontSize: 11, marginTop: 12 }}>{form.sport.length}/3 selected</p>
        </>
      );
    case "sleep":
      return (
        <>
          <StepHeader eyebrow="Recovery" title="How well do you sleep?" accent={accent} />
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <SliderRow
              label="Typical hours"
              value={form.sleepHours}
              onChange={n => update({ sleepHours: n })}
              min={3} max={12} step={0.5}
              unit="h"
              accent={accent}
              testId="slider-onboarding-sleep-hours"
            />
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {SLEEP_QUALITY.map(q => (
                <SelectCard
                  key={q.id}
                  active={form.sleepQuality === q.id}
                  onClick={() => update({ sleepQuality: q.id })}
                  icon={Moon}
                  title={q.label}
                  subtitle={q.desc}
                  accent={accent}
                  testId={`card-onboarding-sleep-quality-${q.id}`}
                />
              ))}
            </div>
          </div>
        </>
      );
    case "stress":
      return (
        <>
          <StepHeader eyebrow="Daily life" title="Stress + work" accent={accent} />
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <div>
              <Label>Stress level</Label>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 8 }}>
                {STRESS.map(s => (
                  <Chip
                    key={s.id}
                    active={form.stress === s.id}
                    onClick={() => update({ stress: s.id })}
                    label={s.label}
                    accent={accent}
                    testId={`chip-onboarding-stress-${s.id}`}
                  />
                ))}
              </div>
            </div>
            <div>
              <Label>Occupation (optional)</Label>
              <div style={{ marginTop: 8 }}>
                <TextInput
                  value={form.occupation}
                  onChange={v => update({ occupation: v })}
                  placeholder="e.g. Software engineer"
                  testId="input-onboarding-occupation"
                />
              </div>
            </div>
            <div>
              <Label>Job activity</Label>
              <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 8 }}>
                {JOB_ACTIVITY.map(j => (
                  <SelectCard
                    key={j.id}
                    active={form.jobActivity === j.id}
                    onClick={() => update({ jobActivity: j.id })}
                    icon={Briefcase}
                    title={j.label}
                    subtitle={j.desc}
                    accent={accent}
                    testId={`card-onboarding-job-activity-${j.id}`}
                  />
                ))}
              </div>
            </div>
          </div>
        </>
      );
    case "limiters":
      return (
        <>
          <StepHeader eyebrow="Headwinds" title="What gets in your way?" subtitle="Pick the top blockers — we'll plan around them." accent={accent} />
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            {LIMITERS.map(l => (
              <Chip
                key={l}
                active={form.limiters.includes(l)}
                onClick={() => update({ limiters: toggleArrayValue(form.limiters, l) })}
                label={l}
                accent={accent}
                testId={`chip-onboarding-limiter-${slug(l)}`}
              />
            ))}
          </div>
        </>
      );
    case "physique":
      return (
        <>
          <StepHeader eyebrow="Where to focus" title="Physique priorities" subtitle="Pick up to 3 areas to bias." accent={accent} />
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            {PHYSIQUE_PRIORITIES.map(p => {
              const active = form.physiquePriorities.includes(p);
              return (
                <Chip
                  key={p}
                  active={active}
                  onClick={() => update({ physiquePriorities: toggleArrayValue(form.physiquePriorities, p, 3) })}
                  label={p}
                  accent={accent}
                  disabled={!active && form.physiquePriorities.length >= 3}
                  testId={`chip-onboarding-physique-${slug(p)}`}
                />
              );
            })}
          </div>
          <p style={{ color: D.muted, fontSize: 11, marginTop: 12 }}>{form.physiquePriorities.length}/3 selected</p>
        </>
      );
    case "body-comp":
      return (
        <>
          <StepHeader eyebrow="The numbers" title="Body composition + target" accent={accent} />
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <SliderRow
              label="Current body fat %"
              value={form.bodyFatPercent}
              onChange={n => update({ bodyFatPercent: n })}
              min={5} max={50} step={1} unit="%"
              accent={accent}
              testId="slider-onboarding-body-fat"
            />
            <SliderRow
              label="Target body fat %"
              value={form.targetBodyFat}
              onChange={n => update({ targetBodyFat: n })}
              min={5} max={40} step={1} unit="%"
              accent={accent}
              testId="slider-onboarding-target-body-fat"
            />
            <SliderRow
              label="Target weight"
              value={form.targetWeightLb}
              onChange={n => update({ targetWeightLb: n })}
              min={80} max={400} step={1} unit="lb"
              accent={accent}
              testId="slider-onboarding-target-weight"
            />
            <SliderRow
              label="Timeframe"
              value={form.targetTimelineWeeks}
              onChange={n => update({ targetTimelineWeeks: n })}
              min={4} max={52} step={1} unit="wk"
              accent={accent}
              testId="slider-onboarding-target-timeframe"
            />
          </div>
        </>
      );
    case "cardio":
      return (
        <>
          <StepHeader eyebrow="Conditioning" title="Cardio split" accent={accent} />
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <SliderRow
              label="Sessions / week"
              value={form.cardioFrequency}
              onChange={n => update({ cardioFrequency: n })}
              min={0} max={7} step={1}
              accent={accent}
              testId="slider-onboarding-cardio-frequency"
            />
            <div>
              <Label>Modalities you enjoy</Label>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 8 }}>
                {CARDIO_MODALITIES.map(m => (
                  <Chip
                    key={m}
                    active={form.cardioModalities.includes(m)}
                    onClick={() => update({ cardioModalities: toggleArrayValue(form.cardioModalities, m) })}
                    label={m}
                    accent={accent}
                    testId={`chip-onboarding-cardio-${slug(m)}`}
                  />
                ))}
              </div>
            </div>
          </div>
        </>
      );
    case "training-time":
      return (
        <>
          <StepHeader eyebrow="When you train" title="Preferred time" accent={accent} />
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {TRAINING_TIME.map(t => (
              <SelectCard
                key={t.id}
                active={form.trainingTime === t.id}
                onClick={() => update({ trainingTime: t.id })}
                icon={Clock}
                title={t.label}
                subtitle={t.desc}
                accent={accent}
                testId={`card-onboarding-training-time-${t.id}`}
              />
            ))}
          </div>
        </>
      );
    case "supplements":
      return (
        <>
          <StepHeader eyebrow="Stack" title="What are you taking?" accent={accent} />
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            {SUPPLEMENTS.map(s => (
              <Chip
                key={s}
                active={form.supplements.includes(s)}
                onClick={() => update({ supplements: toggleArrayValue(form.supplements, s) })}
                label={s}
                accent={accent}
                testId={`chip-onboarding-supplement-${slug(s)}`}
              />
            ))}
          </div>
        </>
      );
    case "motivation":
      return (
        <>
          <StepHeader eyebrow="How we talk to you" title="Motivation style" accent={accent} />
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            {MOTIVATION.map(m => (
              <SelectCard
                key={m.id}
                active={form.motivation === m.id}
                onClick={() => update({ motivation: m.id })}
                icon={Smile}
                title={m.label}
                subtitle={m.desc}
                accent={accent}
                testId={`card-onboarding-motivation-${m.id}`}
              />
            ))}
          </div>
        </>
      );
    case "coach-style":
      return (
        <>
          <StepHeader eyebrow="AI coach personality" title="How should your coach show up?" accent={accent} />
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            {COACH_STYLE.map(c => (
              <SelectCard
                key={c.id}
                active={form.coachStyle === c.id}
                onClick={() => update({ coachStyle: c.id })}
                icon={MessageCircle}
                title={c.label}
                subtitle={c.desc}
                accent={accent}
                testId={`card-onboarding-coach-style-${c.id}`}
              />
            ))}
          </div>
        </>
      );
    case "recovery-tools":
      return (
        <>
          <StepHeader eyebrow="In your toolkit" title="Recovery tools available" accent={accent} />
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            {RECOVERY_TOOLS.map(r => (
              <Chip
                key={r}
                active={form.recoveryTools.includes(r)}
                onClick={() => update({ recoveryTools: toggleArrayValue(form.recoveryTools, r) })}
                label={r}
                accent={accent}
                testId={`chip-onboarding-recovery-${slug(r)}`}
              />
            ))}
          </div>
        </>
      );
    default:
      return null;
  }
}

function Label({ children }: { children: ReactNode }) {
  return (
    <div style={{ color: D.soft, fontSize: 10, letterSpacing: 1.6, textTransform: "uppercase", fontWeight: 700 }}>{children}</div>
  );
}

function slug(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
}

// ── Body stats step (imperial/metric toggle, 3 steppers) ──────────────
function BodyStep({ form, update, accent }: { form: FormState; update: (p: Partial<FormState>) => void; accent: string }) {
  const isMetric = form.units === "metric";
  return (
    <>
      <StepHeader eyebrow="Body stats" title="The basics" subtitle="We use these to set calories and load." accent={accent} />
      <div style={{ display: "flex", gap: 4, marginBottom: 18 }}>
        {(["imperial", "metric"] as const).map(u => (
          <button
            key={u}
            type="button"
            onClick={() => update({ units: u })}
            data-testid={`button-onboarding-units-${u}`}
            style={{
              flex: 1,
              padding: "10px 12px",
              background: form.units === u ? tint(accent, 14) : D.card,
              color: form.units === u ? accent : D.soft,
              border: `1px solid ${form.units === u ? accent : D.border}`,
              fontSize: 11, fontWeight: 700, letterSpacing: 1.2, textTransform: "uppercase",
              cursor: "pointer",
              fontFamily: D.sans,
              borderRadius: 4,
            }}
          >
            {u}
          </button>
        ))}
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
        <div style={{ background: D.card, border: `1px solid ${D.border}`, padding: 16, borderRadius: 8 }}>
          <Label>Age</Label>
          <div style={{ marginTop: 10 }}>
            <Stepper
              value={form.age}
              onChange={n => update({ age: n })}
              min={MIN_AGE} max={100}
              label="Age"
              testId="stepper-onboarding-age"
            />
          </div>
        </div>
        <div style={{ background: D.card, border: `1px solid ${D.border}`, padding: 16, borderRadius: 8 }}>
          <Label>Height</Label>
          <div style={{ marginTop: 10 }}>
            {isMetric ? (
              <Stepper
                value={inToCm(form.heightInches)}
                onChange={n => update({ heightInches: cmToIn(n) })}
                min={120} max={230}
                unit="cm"
                label="Height in centimeters"
                testId="stepper-onboarding-height"
              />
            ) : (
              <Stepper
                value={form.heightInches}
                onChange={n => update({ heightInches: n })}
                min={48} max={90}
                label="Height, feet and inches"
                display={inchesToFtIn}
                parseTyped={typedInches}
                testId="stepper-onboarding-height"
              />
            )}
            <p style={{ textAlign: "center", color: D.muted, fontSize: 11, marginTop: 6 }}>
              {isMetric ? `${inchesToFtIn(form.heightInches)}` : `${inToCm(form.heightInches)} cm · type it as 5'8" or 68`}
            </p>
          </div>
        </div>
        <div style={{ background: D.card, border: `1px solid ${D.border}`, padding: 16, borderRadius: 8 }}>
          <Label>Weight</Label>
          <div style={{ marginTop: 10 }}>
            {isMetric ? (
              <Stepper
                value={lbToKg(form.weightLb)}
                onChange={n => update({ weightLb: kgToLb(n) })}
                min={35} max={230} step={0.5}
                label="Weight in kilograms"
                unit="kg"
                testId="stepper-onboarding-weight"
              />
            ) : (
              <Stepper
                value={form.weightLb}
                onChange={n => update({ weightLb: n })}
                min={80} max={500} step={1}
                label="Weight in pounds"
                unit="lb"
                testId="stepper-onboarding-weight"
              />
            )}
            <p style={{ textAlign: "center", color: D.muted, fontSize: 11, marginTop: 6 }}>
              {isMetric ? `${form.weightLb} lb` : `${lbToKg(form.weightLb)} kg`}
            </p>
          </div>
        </div>
      </div>
    </>
  );
}

// ── Pathway-specific detail mini-step ─────────────────────────────────
function PathwayDetailStep({ form, update, accent }: { form: FormState; update: (p: Partial<FormState>) => void; accent: string }) {
  const p = GOAL_TO_PATHWAY[form.goal];
  if (p === "wedding") {
    return (
      <>
        <StepHeader eyebrow="Pathway detail" title="When's the big day?" subtitle="We reverse-engineer your peaking block from this date." accent={accent} />
        <input
          type="date"
          value={form.weddingEventDate}
          onChange={e => update({ weddingEventDate: e.target.value })}
          data-testid="input-onboarding-wedding-date"
          min={todayKey()}
          style={{
            width: "100%",
            padding: "16px",
            background: D.card,
            border: `1px solid ${D.border}`,
            color: D.white,
            fontSize: 16,
            fontFamily: D.sans,
            outline: "none",
            borderRadius: 8,
          }}
        />
      </>
    );
  }
  if (p === "postpartum") {
    return (
      <>
        <StepHeader eyebrow="Pathway detail" title="Postpartum details" subtitle="We use these to stage nutrition and the weeks 0-6 core return." accent={accent} />
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <div>
            <Label>Delivery date</Label>
            <input
              type="date"
              value={form.postpartumStartDate}
              onChange={e => update({ postpartumStartDate: e.target.value })}
              data-testid="input-onboarding-postpartum-date"
              max={todayKey()}
              style={{
                width: "100%",
                padding: "14px 16px",
                background: D.card,
                border: `1px solid ${D.border}`,
                color: D.white,
                fontSize: 16,
                fontFamily: D.sans,
                outline: "none",
                borderRadius: 8,
                marginTop: 8,
              }}
            />
          </div>
          <div>
            <Label>Currently breastfeeding?</Label>
            <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
              <Chip
                active={form.isBreastfeeding === true}
                onClick={() => update({ isBreastfeeding: true })}
                label="Yes"
                accent={accent}
                testId="chip-onboarding-breastfeeding-yes"
              />
              <Chip
                active={form.isBreastfeeding === false}
                onClick={() => update({ isBreastfeeding: false })}
                label="No"
                accent={accent}
                testId="chip-onboarding-breastfeeding-no"
              />
            </div>
          </div>
        </div>
      </>
    );
  }
  if (p === "healthspan") {
    // Task #415 — capture the athlete's personal VO2max and ApoB
    // targets up-front. Both are optional (0 = "use the default
    // longevity-optimal target on the dashboard"), but soliciting
    // them here turns the trajectory cards into goal-anchored KPIs.
    return (
      <>
        <StepHeader eyebrow="Pathway detail" title="Your healthspan targets" subtitle="Optional — leave at 0 to use longevity-optimal defaults." accent={accent} />
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <div style={{ background: D.card, border: `1px solid ${D.border}`, padding: 16, borderRadius: 8 }}>
            <Label>Target VO₂max (ml/kg/min)</Label>
            <input
              type="number"
              min={0} max={80} step={0.5}
              value={form.healthspanTargetVo2max || ""}
              placeholder="e.g. 50"
              onChange={e => update({ healthspanTargetVo2max: Number(e.target.value) || 0 })}
              data-testid="input-onboarding-healthspan-vo2-target"
              style={{
                width: "100%", padding: "12px 14px", background: D.bg,
                border: `1px solid ${D.border}`, color: D.white,
                fontSize: 16, fontFamily: D.sans, outline: "none",
                borderRadius: 6, marginTop: 8,
              }}
            />
          </div>
          <div style={{ background: D.card, border: `1px solid ${D.border}`, padding: 16, borderRadius: 8 }}>
            <Label>Target ApoB (mg/dL)</Label>
            <input
              type="number"
              min={0} max={150} step={1}
              value={form.healthspanTargetApoB || ""}
              placeholder="e.g. 60"
              onChange={e => update({ healthspanTargetApoB: Number(e.target.value) || 0 })}
              data-testid="input-onboarding-healthspan-apob-target"
              style={{
                width: "100%", padding: "12px 14px", background: D.bg,
                border: `1px solid ${D.border}`, color: D.white,
                fontSize: 16, fontFamily: D.sans, outline: "none",
                borderRadius: 6, marginTop: 8,
              }}
            />
          </div>
        </div>
      </>
    );
  }
  if (p === "intrapartum") {
    return (
      <>
        <StepHeader eyebrow="Pathway detail" title="Estimated due date" subtitle="Drives trimester-aware programming." accent={accent} />
        <input
          type="date"
          value={form.dueDate}
          onChange={e => update({ dueDate: e.target.value })}
          data-testid="input-onboarding-due-date"
          min={todayKey()}
          style={{
            width: "100%",
            padding: "16px",
            background: D.card,
            border: `1px solid ${D.border}`,
            color: D.white,
            fontSize: 16,
            fontFamily: D.sans,
            outline: "none",
            borderRadius: 8,
          }}
        />
      </>
    );
  }
  return null;
}

// ── Secondary goal step (optional) ────────────────────────────────────
// P3, Session A 2026-12-26. Profile has had this picker since 2026-12-24;
// onboarding never asked, so a new athlete's secondary goal stayed empty
// until she found it. Same options and sentences as Profile's sheet
// (`secondaryGoalSummary`, `secondaryGoalCalorieNote`), so the two agree.
function SecondaryGoalStep({ form, update, accent }: { form: FormState; update: (p: Partial<FormState>) => void; accent: string }) {
  const primary = onboardingSecondaryPrimary(form.goal, GOAL_TO_PATHWAY[form.goal]);
  if (!primary) return null;
  const options = secondaryGoalOptions(primary);
  const picked: TrainingGoalKey | "none" = (options as string[]).includes(form.secondaryGoal) ? (form.secondaryGoal as TrainingGoalKey) : "none";
  // Calories follow the calorie goal her main pick sets, named as the
  // Profile "Calorie goal" badge names it.
  const calorieGoal = GOAL_SUB_TYPE_META[goalSubTypeOf({ goalType: GOAL_TO_GOAL_TYPE[form.goal] ?? "maintain" })].label;
  const P = GOAL_PROFILES[primary].label;
  const choices: Array<TrainingGoalKey | "none"> = ["none", ...options];
  return (
    <>
      <StepHeader
        eyebrow="Optional"
        title="Add a secondary goal?"
        subtitle={`${P} stays your main goal. A secondary goal gets a smaller dose in programs the AI builds for you, and your AI coach keeps it in mind. Your recommended plan and Quick Workout follow your main goal. You can change this later in Profile.`}
      />
      <div role="radiogroup" aria-label="Secondary goal" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        {choices.map(key => {
          const active = picked === key;
          const title = key === "none" ? "None" : GOAL_PROFILES[key].label;
          const note = key === "none" ? `Everything follows ${P.toLowerCase()}.` : secondaryGoalSummary(primary, key, form.daysPerWeek);
          const calorieNote = key === "none" ? null : secondaryGoalCalorieNote(primary, key, calorieGoal);
          return (
            <button
              key={key}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => update({ secondaryGoal: key === "none" ? "" : key })}
              data-testid={`card-onboarding-secondary-${key}`}
              style={{
                width: "100%", textAlign: "left", padding: "12px 14px",
                background: active ? tint(accent, 10) : D.card,
                border: `1px solid ${active ? accent : D.border}`,
                borderLeft: `3px solid ${active ? accent : "transparent"}`,
                cursor: "pointer", display: "flex", alignItems: "center", gap: 12,
                color: D.white, fontFamily: D.sans, minHeight: 44,
              }}
            >
              <span style={{ flex: 1, minWidth: 0 }}>
                <span style={{ display: "block", fontSize: 14, fontWeight: active ? 700 : 500, color: active ? D.white : D.off }}>{title}</span>
                {/* t2: the dose is what she's choosing, and t4 is ~2:1 on the light skins (B, 2026-12-26). */}
                <span style={{ display: "block", fontSize: 11, color: D.off, marginTop: 2, lineHeight: 1.4 }} data-testid={`text-onboarding-secondary-note-${key}`}>{note}</span>
                {calorieNote && (
                  // t2, not amber: amber on the light skin is below AA (2026-12-25).
                  <span style={{ display: "block", fontSize: 11, color: D.off, marginTop: 4, lineHeight: 1.45 }} data-testid={`text-onboarding-secondary-calories-${key}`}>{calorieNote}</span>
                )}
              </span>
              {active && <Check size={16} color={accent} />}
            </button>
          );
        })}
      </div>
    </>
  );
}

// ── Schedule step (days/week + session length) ────────────────────────
// Equipment step: tick a checklist, or photograph the space and let the
// coach fill it in (the scanner lands on the same editable checklist).
function EquipmentStep({ form, update, accent }: { form: FormState; update: (p: Partial<FormState>) => void; accent: string }) {
  const [scanner, setScanner] = useState(false);
  const [scanned, setScanned] = useState<string | null>(null);
  return (
    <>
      <StepHeader eyebrow="Your gym" title="What do you have access to?" subtitle="Scan your space or pick everything that applies." />
      <button
        type="button"
        onClick={() => setScanner(true)}
        data-testid="button-onboarding-scan-space"
        style={{
          width: "100%", display: "flex", alignItems: "center", gap: 14, textAlign: "left", cursor: "pointer",
          padding: "14px 16px", marginBottom: 16, borderRadius: 14,
          background: tint(accent, 10), border: `1px solid ${tint(accent, 40)}`, color: C.t1,
        }}
      >
        <span style={{ width: 40, height: 40, borderRadius: 12, background: tint(accent, 18), display: "inline-flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke={accent} strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M23 19a2 2 0 01-2 2H3a2 2 0 01-2-2V8a2 2 0 012-2h4l2-3h6l2 3h4a2 2 0 012 2zM12 17a4 4 0 100-8 4 4 0 000 8z" />
          </svg>
        </span>
        <span style={{ flex: 1 }}>
          <span style={{ display: "block", fontSize: 15, fontWeight: 600 }}>{scanned ? `Scanned: ${scanned}` : "Scan your space"}</span>
          <span style={{ display: "block", fontSize: 12, color: C.t3, marginTop: 2 }}>
            {scanned ? "Tap to rescan — or adjust the list below." : "Snap your gym, garage or room — we'll find the equipment."}
          </span>
        </span>
      </button>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
        {EQUIPMENT.map(eq => (
          <Chip
            key={eq}
            active={form.equipment.includes(eq)}
            onClick={() => update({ equipment: toggleArrayValue(form.equipment, eq) })}
            label={eq}
            accent={accent}
            testId={`chip-onboarding-equipment-${slug(eq)}`}
          />
        ))}
      </div>
      <EquipmentScanner
        open={scanner}
        persist={false}
        title="Scan your training space"
        initialTokens={tokensFromLabels(form.equipment)}
        onClose={() => setScanner(false)}
        onComplete={(r) => {
          setScanner(false);
          setScanned(r.name);
          update({ equipment: labelsFromTokens(r.tokens) });
        }}
      />
    </>
  );
}

function ScheduleStep({ form, update, accent }: { form: FormState; update: (p: Partial<FormState>) => void; accent: string }) {
  return (
    <>
      <StepHeader eyebrow="Your schedule" title="How often, how long?" accent={accent} />
      <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        <div style={{ background: D.card, border: `1px solid ${D.border}`, padding: 16, borderRadius: 8 }}>
          <Label>Days per week</Label>
          <div style={{ display: "flex", gap: 6, marginTop: 10, flexWrap: "wrap" }}>
            {[2, 3, 4, 5, 6, 7].map(d => (
              <Chip
                key={d}
                active={form.daysPerWeek === d}
                onClick={() => update({ daysPerWeek: d })}
                label={`${d}`}
                accent={accent}
                testId={`chip-onboarding-days-${d}`}
              />
            ))}
          </div>
        </div>
        <div style={{ background: D.card, border: `1px solid ${D.border}`, padding: 16, borderRadius: 8 }}>
          <Label>Session length (min)</Label>
          <div style={{ display: "flex", gap: 6, marginTop: 10, flexWrap: "wrap" }}>
            {[30, 45, 60, 75, 90, 120].map(m => (
              <Chip
                key={m}
                active={form.sessionLength === m}
                onClick={() => update({ sessionLength: m })}
                label={`${m}`}
                accent={accent}
                testId={`chip-onboarding-session-${m}`}
              />
            ))}
          </div>
        </div>
      </div>
    </>
  );
}

// ── Bridge screen ─────────────────────────────────────────────────────
function BridgeScreen({
  form, onStartDeep, onSkip,
}: {
  form: FormState;
  onStartDeep: () => void;
  onSkip: () => void;
}) {
  const goalLabel = GOALS.find(g => g.id === form.goal)?.label ?? "Profile";
  const expLabel = EXPERIENCE.find(e => e.id === form.experience)?.label ?? "—";
  const tags = [
    goalLabel,
    expLabel,
    `${form.daysPerWeek}× / wk`,
    `${form.sessionLength} min`,
    ...form.equipment,
    ...form.diet,
    ...form.injuries.filter(i => i !== "None"),
  ].filter(Boolean);

  return (
    <div style={{ flex: 1, display: "flex", flexDirection: "column", maxWidth: 480, width: "100%", margin: "0 auto", padding: "32px 20px 40px", boxSizing: "border-box" }} data-testid="screen-onboarding-bridge">
      <div style={{ marginBottom: 16, color: D.volt, fontSize: 11, fontWeight: 700, letterSpacing: 2, textTransform: "uppercase" }}>
        Core Profile · Complete
      </div>
      <h1 style={{ fontFamily: D.disp, fontSize: 44, lineHeight: 1.05, color: D.white, margin: 0, letterSpacing: 1 }} data-testid="text-onboarding-bridge-title">
        Nice work, {form.name.trim() || "athlete"}.
      </h1>
      <p style={{ color: D.off, fontSize: 14, marginTop: 12, lineHeight: 1.5 }}>
        Your core profile is locked in. Want to spend 2 more minutes for sharper personalization?
      </p>

      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 24 }} data-testid="tags-onboarding-bridge-summary">
        {tags.map((t, i) => (
          <span
            key={`${t}-${i}`}
            style={{
              padding: "6px 12px",
              background: D.card,
              border: `1px solid ${D.border}`,
              color: D.off,
              fontSize: 11,
              fontWeight: 600,
              borderRadius: 999,
            }}
          >
            {t}
          </span>
        ))}
      </div>

      <button
        type="button"
        onClick={onStartDeep}
        data-testid="button-onboarding-start-deep"
        style={{
          marginTop: 32,
          padding: "20px 22px",
          background: tint(D.teal, 16),
          border: `1px solid ${D.teal}`,
          color: D.teal,
          textAlign: "left",
          cursor: "pointer",
          fontFamily: D.sans,
          display: "flex",
          alignItems: "center",
          gap: 14,
          borderRadius: 8,
          boxShadow: `0 0 22px ${D.teal}22`,
        }}
      >
        <Sparkles size={22} color={D.teal} />
        <span style={{ flex: 1 }}>
          <span style={{ display: "block", fontSize: 15, fontWeight: 800, color: D.white }}>
            Complete Deep Profile
          </span>
          <span style={{ display: "block", fontSize: 11, color: D.teal, marginTop: 2, letterSpacing: 1.4, textTransform: "uppercase", fontWeight: 700 }}>
            Recommended · ~2 min
          </span>
        </span>
        <ArrowRight size={18} color={D.teal} />
      </button>

      <button
        type="button"
        onClick={onSkip}
        data-testid="button-onboarding-skip-deep"
        style={{
          marginTop: 14,
          padding: "16px 20px",
          background: "transparent",
          border: `1px solid ${D.border2}`,
          color: D.off,
          fontSize: 13,
          fontWeight: 600,
          cursor: "pointer",
          fontFamily: D.sans,
          borderRadius: 8,
        }}
      >
        Skip — launch with core profile
      </button>
    </div>
  );
}
