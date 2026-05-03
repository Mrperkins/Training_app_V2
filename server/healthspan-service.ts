// Task #415 — Healthspan / longevity service.
// Builds the trajectory dashboard payload for the athlete-facing Healthspan
// hub: longitudinal series + latest + age-/sex-aware target + delta-vs-target
// for every tracked biomarker (VO2 max, ApoB, hs-CRP, BMD, RMR, lipids,
// micronutrients). Also owns the panel→history fan-out so the lab confirm
// flow doesn't have to know about every key we track.
//
// Targets are deliberately opinionated, not "lab reference ranges". They
// reflect the longevity literature (Attia, Lustig, Sinclair, Cooper norms)
// rather than the population mean — the whole point of the pathway is to
// chase healthspan-optimal numbers, not "not-sick" numbers.

import { storage } from "./storage";
import type { BiomarkerPanel } from "@shared/schema";
import { HEALTHSPAN_BIOMARKER_KEYS, type HealthspanBiomarkerKey } from "@shared/schema";

export type Direction = "higher_better" | "lower_better" | "stable";

export interface BiomarkerTarget {
  optimal: number;       // the longevity-optimal value (treat as the "100% line")
  warn: number;          // outside this band → warn chip
  unit: string;
  direction: Direction;
  rationale: string;     // one-sentence explanation surfaced in the UI tooltip
}

export interface TrajectoryPoint {
  date: string;          // YYYY-MM-DD
  value: number;
}

export interface TrajectoryCard {
  key: HealthspanBiomarkerKey;
  label: string;
  unit: string;
  series: TrajectoryPoint[];
  latest: { date: string; value: number } | null;
  previous: { date: string; value: number } | null;  // for delta computation
  target: BiomarkerTarget | null;
  status: "optimal" | "warn" | "off" | "unknown";
  // 1 sentence summary shown under the card title.
  summary: string;
}

export interface HealthspanDashboard {
  cards: TrajectoryCard[];
  // Top-line composite — naive average of card statuses, kept simple
  // because a real biological-age model is a follow-up task (#415 defers).
  compositeStatus: "optimal" | "warn" | "off" | "unknown";
  // Cards intentionally NOT shown on the dashboard (no data + no target);
  // the UI uses this to render an "Add a lab" CTA list.
  missing: { key: HealthspanBiomarkerKey; label: string }[];
}

// ──────────────────────────────────────────────────────────────────────────────
// Targets
// ──────────────────────────────────────────────────────────────────────────────

// Cooper Institute VO2max norms — "Excellent" cutoff per age band (rounded).
// Indexed by age decade (20s..70+) × sex. We treat "Excellent" as the
// healthspan target, not "Average".
const VO2_TARGETS_MALE:   Record<string, number> = { "20": 52, "30": 50, "40": 46, "50": 42, "60": 38, "70": 32 };
const VO2_TARGETS_FEMALE: Record<string, number> = { "20": 44, "30": 42, "40": 38, "50": 34, "60": 30, "70": 26 };

function ageBand(age: number): string {
  if (age < 30) return "20";
  if (age < 40) return "30";
  if (age < 50) return "40";
  if (age < 60) return "50";
  if (age < 70) return "60";
  return "70";
}

function vo2Target(age: number | null, sex: "male" | "female" | null): BiomarkerTarget {
  const a = age ?? 40;
  const s = sex ?? "male";
  const table = s === "female" ? VO2_TARGETS_FEMALE : VO2_TARGETS_MALE;
  const optimal = table[ageBand(a)];
  return {
    optimal, warn: optimal - 5, unit: "ml/kg/min", direction: "higher_better",
    rationale: "Each +1 ml/kg/min of VO₂max ≈ ~9% lower all-cause mortality (Mandsager 2018).",
  };
}

// Static targets — the same number for every athlete, so we cache as a const map.
const STATIC_TARGETS: Partial<Record<HealthspanBiomarkerKey, BiomarkerTarget>> = {
  apoB: {
    optimal: 60, warn: 80, unit: "mg/dL", direction: "lower_better",
    rationale: "ApoB <60 mg/dL is associated with the lowest CVD event rates (Sniderman, EAS 2022).",
  },
  ldl: {
    optimal: 70, warn: 100, unit: "mg/dL", direction: "lower_better",
    rationale: "LDL <70 mg/dL is the longevity-optimal target; <100 is acceptable.",
  },
  hdl: {
    optimal: 60, warn: 40, unit: "mg/dL", direction: "higher_better",
    rationale: "HDL >60 mg/dL is protective; <40 is a CVD risk factor.",
  },
  triglycerides: {
    optimal: 80, warn: 150, unit: "mg/dL", direction: "lower_better",
    rationale: "Fasting trigs <80 mg/dL track with high insulin sensitivity.",
  },
  lpA: {
    optimal: 30, warn: 50, unit: "mg/dL", direction: "lower_better",
    rationale: "Lp(a) is largely genetic; >50 mg/dL is an independent CVD risk multiplier.",
  },
  hsCRP: {
    optimal: 0.5, warn: 1.0, unit: "mg/L", direction: "lower_better",
    rationale: "hs-CRP <1 mg/L is the low-inflammation tier; >2 is high-risk.",
  },
  bmd: {
    optimal: 1.2, warn: 1.0, unit: "g/cm²", direction: "higher_better",
    rationale: "Higher BMD reduces fracture risk decades out; bone-loading lifts move this number.",
  },
  ferritin: {
    optimal: 100, warn: 30, unit: "ng/mL", direction: "higher_better",
    rationale: "Adequate iron stores support oxygen delivery; <30 ng/mL is functional deficiency.",
  },
  vitaminD: {
    optimal: 50, warn: 30, unit: "ng/mL", direction: "higher_better",
    rationale: "25(OH)D 40–60 ng/mL supports bone, immune, and muscle function.",
  },
  hemoglobin: {
    optimal: 14.5, warn: 12.5, unit: "g/dL", direction: "higher_better",
    rationale: "Optimal Hgb supports VO₂max and recovery; low Hgb caps endurance ceiling.",
  },
  freeTestosterone: {
    optimal: 15, warn: 9, unit: "ng/dL", direction: "higher_better",
    rationale: "Free T in the upper quartile correlates with muscle mass + healthspan markers.",
  },
  cortisol: {
    optimal: 12, warn: 20, unit: "µg/dL", direction: "stable",
    rationale: "AM cortisol 6–18 µg/dL; chronic high cortisol erodes muscle and sleep quality.",
  },
  rmr: {
    optimal: 1700, warn: 1300, unit: "kcal/day", direction: "stable",
    rationale: "RMR tracks metabolic health; sustained drops can signal energy-availability issues.",
  },
};

const KEY_LABEL: Record<HealthspanBiomarkerKey, string> = {
  vo2max: "VO₂ Max",
  apoB: "ApoB",
  ldl: "LDL",
  hdl: "HDL",
  triglycerides: "Triglycerides",
  lpA: "Lp(a)",
  hsCRP: "hs-CRP",
  bmd: "Bone Density",
  rmr: "RMR (measured)",
  ferritin: "Ferritin",
  vitaminD: "Vitamin D",
  freeTestosterone: "Free Testosterone",
  cortisol: "Cortisol (AM)",
  hemoglobin: "Hemoglobin",
};

const KEY_UNIT: Record<HealthspanBiomarkerKey, string> = {
  vo2max: "ml/kg/min", apoB: "mg/dL", ldl: "mg/dL", hdl: "mg/dL",
  triglycerides: "mg/dL", lpA: "mg/dL", hsCRP: "mg/L", bmd: "g/cm²",
  rmr: "kcal/day", ferritin: "ng/mL", vitaminD: "ng/mL",
  freeTestosterone: "ng/dL", cortisol: "µg/dL", hemoglobin: "g/dL",
};

// Cards we surface by default on the dashboard (the "Healthspan Big 5"
// + lipids + bone). Other keys still live in history but are folded into a
// "More markers" tab so the dashboard stays scannable.
export const PRIMARY_KEYS: HealthspanBiomarkerKey[] = [
  "vo2max", "apoB", "hsCRP", "bmd", "rmr", "ldl", "hdl", "triglycerides", "lpA",
];

function classify(value: number, target: BiomarkerTarget | null): "optimal" | "warn" | "off" | "unknown" {
  if (!target) return "unknown";
  const { optimal, warn, direction } = target;
  if (direction === "higher_better") {
    if (value >= optimal) return "optimal";
    if (value >= warn)    return "warn";
    return "off";
  }
  if (direction === "lower_better") {
    if (value <= optimal) return "optimal";
    if (value <= warn)    return "warn";
    return "off";
  }
  // stable — within ±15% of optimal is "optimal", ±30% is warn.
  const ratio = Math.abs(value - optimal) / optimal;
  if (ratio <= 0.15) return "optimal";
  if (ratio <= 0.30) return "warn";
  return "off";
}

function summarize(card: Pick<TrajectoryCard, "latest" | "previous" | "target" | "status" | "label">): string {
  if (!card.latest || !card.target) return `No ${card.label.toLowerCase()} data yet — add a lab.`;
  const v = card.latest.value;
  const t = card.target.optimal;
  const pct = card.target.direction === "lower_better"
    ? Math.round((v / t - 1) * 100)
    : Math.round((v / t - 1) * 100);
  const sign = pct > 0 ? "+" : "";
  if (card.status === "optimal") return `On target (${sign}${pct}% vs optimal).`;
  if (card.status === "warn")    return `Approaching target (${sign}${pct}% vs optimal).`;
  return `Off target (${sign}${pct}% vs optimal).`;
}

export async function buildHealthspanDashboard(userId: string): Promise<HealthspanDashboard> {
  const profile = await storage.getUserProfile(userId);
  const age = profile?.age ?? null;
  const sex = (profile?.sex as "male" | "female" | null) ?? null;
  // Pull last 5 years of history — long enough for trajectory, short enough
  // to keep the payload cheap.
  const sinceDate = new Date(Date.now() - 5 * 365 * 24 * 3600 * 1000)
    .toISOString().slice(0, 10);
  const allRows = await storage.getAllBiomarkerHistory(userId, sinceDate);
  const byKey = new Map<string, typeof allRows>();
  for (const row of allRows) {
    const arr = byKey.get(row.key) ?? [];
    arr.push(row);
    byKey.set(row.key, arr);
  }

  const cards: TrajectoryCard[] = [];
  const missing: { key: HealthspanBiomarkerKey; label: string }[] = [];

  for (const key of PRIMARY_KEYS) {
    const rows = byKey.get(key) ?? [];
    const target: BiomarkerTarget | null =
      key === "vo2max" ? vo2Target(age, sex) : (STATIC_TARGETS[key] ?? null);

    const series: TrajectoryPoint[] = rows.map(r => ({ date: r.observedDate, value: r.value }));
    const latest = series.length ? series[series.length - 1] : null;
    const previous = series.length > 1 ? series[series.length - 2] : null;
    const status = latest ? classify(latest.value, target) : "unknown";
    const card: TrajectoryCard = {
      key,
      label: KEY_LABEL[key],
      unit: KEY_UNIT[key],
      series, latest, previous, target, status,
      summary: "",
    };
    card.summary = summarize(card);

    if (latest) cards.push(card);
    else missing.push({ key, label: KEY_LABEL[key] });
  }

  // Composite — worst non-optimal status wins, otherwise optimal.
  const statuses = cards.map(c => c.status);
  const compositeStatus: HealthspanDashboard["compositeStatus"] =
    statuses.length === 0 ? "unknown"
      : statuses.includes("off")  ? "off"
      : statuses.includes("warn") ? "warn"
      : "optimal";

  return { cards, compositeStatus, missing };
}

// ──────────────────────────────────────────────────────────────────────────────
// Ingestion helpers — called from the lab-report confirm flow.
// ──────────────────────────────────────────────────────────────────────────────

export async function upsertBiomarkerHistory(data: {
  userId: string; key: string; value: number; unit: string;
  observedDate: string; source: string;
  labReportId?: number | null; biomarkerPanelId?: number | null;
  notes?: string | null;
}): Promise<void> {
  if (!data || !Number.isFinite(data.value)) return;
  if (!HEALTHSPAN_BIOMARKER_KEYS.includes(data.key as HealthspanBiomarkerKey)) {
    console.warn(`[healthspan] dropping unknown biomarker key: ${data.key}`);
    return;
  }
  await storage.upsertBiomarkerHistory(data);
}

// Fan a confirmed blood panel out into one history row per non-null marker.
export async function ingestPanelIntoHistory(
  userId: string,
  panel: BiomarkerPanel,
  labReportId: number | null,
): Promise<void> {
  const date = panel.labDate;
  const fanout: Array<[string, number | null, string]> = [
    ["apoB",             panel.apoBMgDl,             "mg/dL"],
    ["ldl",              panel.ldlMgDl,              "mg/dL"],
    ["hdl",              panel.hdlMgDl,              "mg/dL"],
    ["triglycerides",    panel.triglyceridesMgDl,    "mg/dL"],
    ["lpA",              panel.lpAMgDl,              "mg/dL"],
    ["hsCRP",            panel.hsCrpMgL,             "mg/L"],
    ["ferritin",         panel.ferritinNgMl,         "ng/mL"],
    ["vitaminD",         panel.vitaminDNgMl,         "ng/mL"],
    ["freeTestosterone", panel.freeTestosteroneNgDl, "ng/dL"],
    ["cortisol",         panel.cortisolUgDl,         "µg/dL"],
    ["hemoglobin",       panel.hemoglobinGDl,        "g/dL"],
  ];
  for (const [key, value, unit] of fanout) {
    if (value == null || !Number.isFinite(value)) continue;
    await upsertBiomarkerHistory({
      userId, key, value, unit, observedDate: date,
      source: "biomarker_panel",
      labReportId, biomarkerPanelId: panel.id, notes: null,
    });
  }
}

// ──────────────────────────────────────────────────────────────────────────────
// Coach drift detection — called from the daily coach-alert sweep. Surfaces
// adverse trends (ApoB up >15%, VO2 down >10%, hs-CRP up >50%) over a 90-day
// rolling window so the coach can intervene before the trajectory hardens.
// ──────────────────────────────────────────────────────────────────────────────

export interface DriftFinding {
  key: HealthspanBiomarkerKey;
  label: string;
  oldValue: number; oldDate: string;
  newValue: number; newDate: string;
  pctChange: number;          // signed % change (+/- vs old)
  severity: "info" | "warning" | "alert";
  message: string;
}

const DRIFT_RULES: Array<{
  key: HealthspanBiomarkerKey;
  threshold: number;          // absolute % move
  direction: "increase" | "decrease";
  severity: "warning" | "alert";
  buildMessage: (oldV: number, newV: number) => string;
}> = [
  { key: "apoB",   threshold: 15, direction: "increase", severity: "warning",
    buildMessage: (o, n) => `ApoB rose from ${o} → ${n} mg/dL — review diet, statin candidacy, fiber.` },
  { key: "vo2max", threshold: 10, direction: "decrease", severity: "warning",
    buildMessage: (o, n) => `VO₂max dropped from ${o} → ${n} ml/kg/min — review Zone-2 volume + VO2 intervals.` },
  { key: "hsCRP",  threshold: 50, direction: "increase", severity: "warning",
    buildMessage: (o, n) => `hs-CRP rose from ${o} → ${n} mg/L — investigate inflammation drivers (sleep, alcohol, infection).` },
  { key: "bmd",    threshold: 5,  direction: "decrease", severity: "alert",
    buildMessage: (o, n) => `BMD dropped from ${o} → ${n} g/cm² — escalate bone-loading lifts and refer if T-score worsens.` },
];

// Task #415 — Programming bias for the healthspan pathway. Returns the
// recommended weekly cardio template: Zone-2 base every training day with
// one weekly VO2-max interval session, plus a "lift bias" the resistance
// programmer can read to favor compound bone-loading lifts and exclude
// the loaded-spinal-flexion contraindication declared in shared/pathways.
export interface HealthspanProgrammingBias {
  pathway: "healthspan";
  cardioWeek: {
    zone2SessionsPerWeek: number;
    zone2MinutesPerSession: number;
    vo2IntervalsPerWeek: number;
    vo2IntervalProtocol: string;
    rationale: string;
  };
  resistanceBias: {
    preferredLifts: string[];
    avoidLifts: string[];
    minHeavyLowerBodySessionsPerWeek: number;
    rationale: string;
  };
}

export function getHealthspanProgrammingBias(): HealthspanProgrammingBias {
  return {
    pathway: "healthspan",
    cardioWeek: {
      zone2SessionsPerWeek: 3,
      zone2MinutesPerSession: 45,
      vo2IntervalsPerWeek: 1,
      // Norwegian 4x4 — best-evidenced protocol for raising VO2max in
      // healthy adults (Helgerud 2007, Wisløff 2009).
      vo2IntervalProtocol: "4 × 4 min @ 90-95% HRmax / 3 min active recovery",
      rationale: "Zone-2 grows mitochondrial density + raises fat-oxidation ceiling; one weekly VO2 session protects/raises VO2max — the strongest known modifiable predictor of all-cause mortality.",
    },
    resistanceBias: {
      preferredLifts: ["back squat", "front squat", "deadlift", "Romanian deadlift", "hip thrust", "overhead press", "weighted carry"],
      avoidLifts: ["loaded spinal flexion", "weighted sit-up", "Roman chair"],
      minHeavyLowerBodySessionsPerWeek: 2,
      rationale: "Heavy axial loading is the dominant signal for maintaining/raising BMD past midlife; loaded spinal flexion is contraindicated for at-risk lumbar discs.",
    },
  };
}

export async function detectHealthspanDrift(userId: string): Promise<DriftFinding[]> {
  const findings: DriftFinding[] = [];
  const sinceDate = new Date(Date.now() - 90 * 24 * 3600 * 1000).toISOString().slice(0, 10);
  for (const rule of DRIFT_RULES) {
    // Compare latest in window vs the most recent value BEFORE the window —
    // 90d trend, not strictly within-window first/last (which would miss
    // the case where the only in-window reading is just one point).
    const inWindow = await storage.getBiomarkerHistory(userId, rule.key, sinceDate);
    const all = await storage.getBiomarkerHistory(userId, rule.key);
    if (inWindow.length === 0) continue;
    const latest = inWindow[inWindow.length - 1];
    // Anchor = newest reading older than the window; falls back to the
    // earliest in-window reading when there's nothing older.
    const olderThanWindow = all.filter(r => r.observedDate < sinceDate);
    const anchor = olderThanWindow.length
      ? olderThanWindow[olderThanWindow.length - 1]
      : (inWindow.length > 1 ? inWindow[0] : null);
    if (!anchor || anchor.value === 0) continue;

    const pct = ((latest.value - anchor.value) / anchor.value) * 100;
    const adverseMove = rule.direction === "increase"
      ? pct >= rule.threshold
      : pct <= -rule.threshold;
    if (!adverseMove) continue;

    findings.push({
      key: rule.key,
      label: KEY_LABEL[rule.key],
      oldValue: anchor.value, oldDate: anchor.observedDate,
      newValue: latest.value, newDate: latest.observedDate,
      pctChange: Math.round(pct * 10) / 10,
      severity: rule.severity,
      message: rule.buildMessage(anchor.value, latest.value),
    });
  }
  return findings;
}
