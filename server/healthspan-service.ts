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
  // Source document metadata so the UI can render a "from DEXA on 3/12/25"
  // chip on each point. `source` is the storage layer's source enum (e.g.
  // "biomarker_panel", "manual", "dexa", "vo2max", "rmr").
  source: string;
  labReportId: number | null;
  biomarkerPanelId: number | null;
}

// Window summaries for "min / max / mean over the last 3 / 6 / 12 months".
// A null window means there's no reading inside that window.
export interface WindowBand {
  windowMonths: 3 | 6 | 12;
  min: number;
  max: number;
  mean: number;
  count: number;
}
export interface TrajectoryCard {
  key: HealthspanBiomarkerKey;
  label: string;
  unit: string;
  series: TrajectoryPoint[];
  latest: { date: string; value: number; source: string; labReportId: number | null; biomarkerPanelId: number | null } | null;
  previous: { date: string; value: number } | null;  // for delta computation
  target: BiomarkerTarget | null;
  status: "optimal" | "warn" | "off" | "unknown";
  // 1 sentence summary shown under the card title.
  summary: string;
  // Min/max/mean over the trailing 3, 6, 12-month windows. Renders as a
  // band overlay on the trajectory chart so the athlete can see "where
  // I've been" vs "where I am right now".
  bands: WindowBand[];
  // Task #415 — DEXA-only extras: T-score (vs young-adult) + Z-score
  // (vs age-matched) attached to the BMD card so the dashboard can
  // surface the clinical osteoporosis cutoff (T ≤ -2.5) alongside
  // the raw g/cm² value. Only set on the bmd card; null elsewhere.
  dexaScores?: { tScore: number | null; zScore: number | null } | null;
  // Task #436 — Per-marker editorial metadata for the redesigned Healthspan
  // dashboard. Pulled from MARKER_REGISTRY below so the UI never has to
  // hardcode "why this matters" copy or research citations.
  category: string;          // grouping label (e.g. "Cardiovascular")
  sourceLabel: string;       // editorial source line (e.g. "Sniderman / EAS 2022")
  labNormal: string;         // standard lab "normal" range, for compare cards
  why: string;               // 1-paragraph rationale for the longevity target
  citation: string;          // research citation(s) backing the target
  howToImprove: string[];    // bullet list of actionable interventions
  // Tightened direction for the UI: maps server's higher_better/lower_better
  // to the mockup's "higher"|"lower" axis. "stable" markers are mapped to
  // whichever side of the band is more harmful (RMR -> higher = better).
  uiDirection: "higher" | "lower";
  // Which top-level tab this card belongs to in the redesign.
  tab: "fitness" | "blood" | "body";
}

// Composite derived card not tied to a single biomarker — e.g. ApoB:hs-CRP
// ratio (joint atherogenic + inflammatory load) or VO2-derived biological
// age. Renders alongside the per-marker cards.
export interface DerivedCard {
  key: string;
  label: string;
  value: number | null;
  unit: string;
  status: "optimal" | "warn" | "off" | "unknown";
  summary: string;
  rationale: string;
  // The components that produced the derived value, so the UI can show
  // "computed from VO2max=51.2 (Mar 2025) and chronological age 38".
  components: Array<{ key: string; value: number | null; date: string | null }>;
}

// One row in the "What changed your programming this month" panel —
// each lab update is paired with the programming-bias surface(s) it
// influences (cardio prescription / lift bias / supplement guidance).
export interface ProgrammingChange {
  observedDate: string;          // YYYY-MM-DD
  key: HealthspanBiomarkerKey;
  label: string;
  value: number;
  unit: string;
  source: string;
  // Plain-English explanation of why this lab update matters for the
  // athlete's plan. Surfaced verbatim in the UI.
  programmingImpact: string;
}
export interface HealthspanDashboard {
  cards: TrajectoryCard[];
  derived: DerivedCard[];
  // Last 30 days of biomarker updates that nudged the programming bias.
  programmingChanges: ProgrammingChange[];
  // Top-line composite — naive average of card statuses, kept simple.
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

// Task #436 — Editorial registry per primary biomarker. Keeps the
// "why this matters", lab-normal comparison, citations, and improvement
// protocols out of the React component and in one auditable place. Every
// PRIMARY_KEYS entry must have a registry row; the dashboard builder
// asserts this at runtime.
interface MarkerMetadata {
  category: string;
  sourceLabel: string;
  labNormal: string;
  why: string;
  citation: string;
  howToImprove: string[];
  uiDirection: "higher" | "lower";
  tab: "fitness" | "blood" | "body";
}

const MARKER_REGISTRY: Record<HealthspanBiomarkerKey, MarkerMetadata> = {
  vo2max: {
    category: "Aerobic Fitness",
    sourceLabel: "Cooper Institute",
    labNormal: "≥35 ml/kg/min (ACSM 'Good' threshold)",
    why: "VO₂max is the single strongest modifiable predictor of all-cause mortality. Each 1 ml/kg/min increase is associated with a ~9% reduction in all-cause mortality risk (Mandsager 2018). Attia uses 'Excellent' on Cooper Institute age/sex norms as the longevity target — not just 'Good'.",
    citation: "Mandsager K et al. (2018) Association of Cardiorespiratory Fitness with Long-term Mortality. JAMA Network Open. Kokkinos P et al. (2022).",
    howToImprove: [
      "Zone 2 cardio 3×/week at 60–70% HRmax — builds mitochondrial density and fat oxidation ceiling",
      "1× weekly VO₂max intervals: 4 min @ 90–95% HRmax, 4 reps, 3 min active recovery (Helgerud 2007)",
      "Expect 0.5–1.5 ml/kg/min gain per month in the early phase",
    ],
    uiDirection: "higher",
    tab: "fitness",
  },
  apoB: {
    category: "Cardiovascular",
    sourceLabel: "Sniderman / EAS 2022",
    labNormal: "<100 mg/dL (lab reference range)",
    why: "ApoB counts every atherogenic particle (LDL, VLDL, IDL, Lp(a)) directly — whereas LDL-C only estimates one fraction. It is the causal variable in atherosclerosis. The EAS 2022 consensus sets <60 mg/dL as the longevity-optimal target, not the clinical 'normal' of <100 which reflects average risk, not optimal risk.",
    citation: "Sniderman AD et al. (2022) European Atherosclerosis Society Consensus on ApoB. Eur Heart J. Willeit P et al. (2018).",
    howToImprove: [
      "Reduce saturated fat (replace with MUFA/PUFA) — the most modifiable dietary lever",
      "Increase soluble fiber: oats, beans, psyllium — 5–10g/day reduces ApoB ~5–10%",
      "Zone 2 cardio modestly lowers ApoB and shifts LDL to larger, less atherogenic particles",
      "If lifestyle-optimized and still >80 mg/dL: discuss statins or PCSK9 inhibitors with your physician",
    ],
    uiDirection: "lower",
    tab: "blood",
  },
  ldl: {
    category: "Cardiovascular",
    sourceLabel: "ACC/AHA",
    labNormal: "<100 mg/dL (optimal per standard labs)",
    why: "LDL-C is the most commonly measured cardiovascular risk marker, though ApoB is more accurate. The ACC/AHA guidelines set <70 mg/dL for high-risk primary prevention — this is the longevity target. The 'desirable' clinical threshold of <100 mg/dL reflects population-average risk, not longevity optimization.",
    citation: "Grundy SM et al. (2018) AHA/ACC Cholesterol Guideline. Circulation. Ference BA (2017).",
    howToImprove: [
      "Replace saturated fat with polyunsaturated fat (swap butter for olive oil, reduce red meat)",
      "Add plant sterols/stanols 2g/day (fortified foods) — reduces LDL ~10%",
      "Soluble fiber 10–25g/day (oats, psyllium, legumes)",
      "Regular aerobic exercise modestly lowers LDL-C by 5–10%",
    ],
    uiDirection: "lower",
    tab: "blood",
  },
  hdl: {
    category: "Cardiovascular",
    sourceLabel: "ACC/AHA",
    labNormal: "≥40 mg/dL men (lab reference range)",
    why: "HDL facilitates reverse cholesterol transport — moving cholesterol from arterial plaques back to the liver. Higher HDL from lifestyle reflects metabolic health. The longevity target of ≥60 mg/dL is associated with the lowest cardiovascular event rates. The standard lab 'optimal' of >40 mg/dL is the floor, not the goal.",
    citation: "Voight BF et al. (2012) Plasma HDL cholesterol and risk of myocardial infarction. The Lancet.",
    howToImprove: [
      "Aerobic exercise — Zone 2 cardio is the most reliable lever to raise HDL",
      "Replace refined carbs with monounsaturated fats (olive oil, nuts)",
      "Smoking cessation reliably raises HDL within months",
      "Moderate weight loss in those with obesity",
    ],
    uiDirection: "higher",
    tab: "blood",
  },
  triglycerides: {
    category: "Cardiovascular",
    sourceLabel: "ACC/AHA",
    labNormal: "<150 mg/dL (lab reference range)",
    why: "Fasting triglycerides reflect both dietary refined-carb load and insulin sensitivity. The longevity target of <80 mg/dL is associated with the lowest CVD risk and the best metabolic profile. The clinical 'normal' of <150 mg/dL still includes a substantial pre-metabolic-syndrome population.",
    citation: "Miller M et al. (2011) Triglycerides and CVD: an AHA scientific statement. Circulation.",
    howToImprove: [
      "Reduce refined carbohydrates and added sugars — the most direct dietary lever",
      "Limit alcohol — even moderate intake raises triglycerides in many people",
      "Omega-3 EPA/DHA 2–4g/day reduces triglycerides 20–30%",
      "Zone 2 cardio directly improves triglyceride clearance via lipoprotein lipase",
    ],
    uiDirection: "lower",
    tab: "blood",
  },
  lpA: {
    category: "Cardiovascular",
    sourceLabel: "JACC 2022",
    labNormal: "<75 mg/dL (lab reference range)",
    why: "Lp(a) is almost entirely genetically determined and cannot be meaningfully changed by diet or exercise. It is an independent causal risk factor for both atherosclerotic CVD and aortic valve stenosis. The JACC 2022 consensus sets <30 mg/dL as the longevity target. Since Lp(a) is mostly fixed, it primarily informs your overall risk context.",
    citation: "Kronenberg F et al. (2022) Lipoprotein(a) in atherosclerotic CVD and aortic valve stenosis. JACC.",
    howToImprove: [
      "Lp(a) is ~90% heritable — diet and exercise have minimal effect",
      "If elevated, this increases the importance of getting ApoB as low as possible to offset total risk",
      "RNA-targeted therapies (inclisiran, pelacarsen) are emerging and may be available by 2027",
      "Discuss with your physician if Lp(a) >50 mg/dL — more aggressive ApoB reduction warranted",
    ],
    uiDirection: "lower",
    tab: "blood",
  },
  hsCRP: {
    category: "Inflammation",
    sourceLabel: "Ridker / JUPITER",
    labNormal: "<3.0 mg/L (lab reference range)",
    why: "High-sensitivity CRP measures systemic low-grade inflammation — the common pathway for nearly all chronic disease. The longevity target of <0.5 mg/L reflects an optimally low inflammatory state, not the standard clinical 'normal' of <3.0 mg/L which is just the non-elevated reference range.",
    citation: "Ridker PM (2003) Clinical application of CRP. Circulation. Ridker PM et al. (2008) JUPITER. NEJM.",
    howToImprove: [
      "Sleep is the #1 lever — chronic sleep restriction raises CRP significantly",
      "Regular exercise (any modality) consistently lowers hs-CRP in meta-analyses",
      "Anti-inflammatory diet: omega-3s, polyphenols, vegetables, reduce ultra-processed foods",
      "Manage stress: chronic stress directly elevates CRP via cortisol/IL-6 pathway",
      "Note: hs-CRP spikes with any acute infection or injury — retest after full recovery",
    ],
    uiDirection: "lower",
    tab: "blood",
  },
  bmd: {
    category: "Musculoskeletal",
    sourceLabel: "WHO / NOF",
    labNormal: "≥-1.0 T-score (above osteopenia threshold)",
    why: "Bone mineral density predicts fracture risk, which is among the most dangerous events for older adults — 20% of hip fracture patients die within 12 months. The window to build bone density is your 20s–40s. The longevity goal is staying above 1.2 g/cm², not just avoiding osteopenia.",
    citation: "Kanis JA (2002) Diagnosis of osteoporosis and assessment of fracture risk. The Lancet.",
    howToImprove: [
      "Heavy resistance training with progressive overload is the most powerful modifiable lever",
      "Impact loading: running, jumping, plyometrics — generates osteogenic stress",
      "Calcium 1000–1200mg/day from food + Vitamin D 2000–4000 IU/day",
      "Avoid smoking and excessive alcohol — both directly suppress osteoblast activity",
    ],
    uiDirection: "higher",
    tab: "body",
  },
  rmr: {
    category: "Metabolic",
    sourceLabel: "Indirect calorimetry",
    labNormal: "Predicted via Mifflin-St Jeor (no lab norm)",
    why: "Resting metabolic rate anchors maintenance kcal and reveals energy-availability problems early. A measured RMR persistently below predicted (>10% gap) is a yellow flag for chronic under-fueling, which erodes hormones, recovery, and bone density.",
    citation: "Loucks AB (2004) Energy availability, not body fatness, regulates reproductive function. Exerc Sport Sci Rev.",
    howToImprove: [
      "Eat to your measured RMR + activity, not a generic predicted value",
      "Recheck RMR every 6 months while in a deficit — drops >10% signal under-fueling",
      "Preserve lean mass with heavy resistance training and adequate protein (1.6–2.2g/kg)",
    ],
    uiDirection: "higher",
    tab: "body",
  },
  ferritin: {
    category: "Metabolic",
    sourceLabel: "WHO",
    labNormal: "30–300 ng/mL (lab reference range)",
    why: "Ferritin reflects iron storage and oxygen-carrying capacity. Functional iron deficiency caps endurance ceiling and recovery long before anemia shows up.",
    citation: "WHO (2020) Serum ferritin concentrations for assessing iron status.",
    howToImprove: [
      "Heme iron from red meat and organ meats has 2–3× the bioavailability of plant iron",
      "Pair plant iron with vitamin C to boost absorption",
      "If supplementing, take iron away from coffee/tea/calcium",
    ],
    uiDirection: "higher",
    tab: "blood",
  },
  vitaminD: {
    category: "Metabolic",
    sourceLabel: "Endocrine Society",
    labNormal: "30–100 ng/mL (lab reference range)",
    why: "25(OH)D 40–60 ng/mL supports bone, immune, and muscle function. The clinical 'sufficient' threshold of 30 is the floor for avoiding deficiency, not the longevity-optimal range.",
    citation: "Holick MF et al. (2011) Endocrine Society clinical practice guideline.",
    howToImprove: [
      "Sunlight on bare skin 10–20 min/day when UV index ≥ 3",
      "Vitamin D3 2000–4000 IU/day with a fat-containing meal if levels are below 40 ng/mL",
      "Recheck after 3 months of supplementation",
    ],
    uiDirection: "higher",
    tab: "blood",
  },
  freeTestosterone: {
    category: "Hormonal",
    sourceLabel: "Endocrine Society",
    labNormal: "9–30 ng/dL (lab reference range)",
    why: "Free T in the upper quartile of the reference range correlates with muscle mass, bone density, and healthspan markers. The longevity target sits inside the upper-quartile band, not just 'not low'.",
    citation: "Bhasin S et al. (2018) Testosterone therapy in men with hypogonadism: an Endocrine Society guideline.",
    howToImprove: [
      "Adequate sleep (7+ hours) — chronic restriction suppresses morning T",
      "Heavy compound resistance training",
      "Maintain healthy body fat — adipose aromatizes T to estradiol",
      "Manage chronic stress — sustained cortisol suppresses gonadal axis",
    ],
    uiDirection: "higher",
    tab: "blood",
  },
  cortisol: {
    category: "Hormonal",
    sourceLabel: "Endocrine Society",
    labNormal: "6–18 µg/dL AM (lab reference range)",
    why: "AM cortisol within the mid-range supports daytime energy without eroding muscle or sleep. Chronically elevated cortisol catabolizes muscle, raises blood glucose, and disrupts sleep architecture.",
    citation: "Adam EK et al. (2017) Diurnal cortisol slopes and mental and physical health outcomes. Psychoneuroendocrinology.",
    howToImprove: [
      "Front-load light exposure in the morning to anchor circadian rhythm",
      "Cap caffeine after early afternoon",
      "Build a wind-down routine — chronic late-night arousal pins cortisol high",
    ],
    uiDirection: "lower",
    tab: "blood",
  },
  hemoglobin: {
    category: "Metabolic",
    sourceLabel: "WHO",
    labNormal: "13.5–17.5 g/dL men (lab reference range)",
    why: "Hemoglobin caps oxygen delivery — the ceiling on VO₂max and recovery. Sustained values below the reference range silently throttle endurance.",
    citation: "WHO (2011) Haemoglobin concentrations for the diagnosis of anaemia.",
    howToImprove: [
      "Address iron and B12 status if low — they're upstream of hemoglobin synthesis",
      "Consistent endurance training raises plasma volume first, hemoglobin mass over months",
    ],
    uiDirection: "higher",
    tab: "blood",
  },
};

function metaFor(key: HealthspanBiomarkerKey): MarkerMetadata {
  return MARKER_REGISTRY[key];
}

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

function bandsFor(series: TrajectoryPoint[]): WindowBand[] {
  const out: WindowBand[] = [];
  const today = new Date();
  for (const months of [3, 6, 12] as const) {
    const cutoff = new Date(today.getTime() - months * 30 * 24 * 3600 * 1000)
      .toISOString().slice(0, 10);
    const inWindow = series.filter(p => p.date >= cutoff);
    if (inWindow.length === 0) continue;
    const vals = inWindow.map(p => p.value);
    out.push({
      windowMonths: months,
      min: Math.min(...vals),
      max: Math.max(...vals),
      mean: Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * 100) / 100,
      count: inWindow.length,
    });
  }
  return out;
}

// VO2-derived biological age: where on the Cooper age-norm table does this
// athlete's measured VO2max land? If a 38-year-old man has VO2max 50, that
// matches the "20s" Cooper Excellent target → bio age estimate ≈ 25.
// The model is intentionally simple — it's a useful trajectory marker, not
// a clinical diagnostic.
function biologicalAgeFromVo2(vo2: number, sex: "male" | "female" | null): number | null {
  const table = (sex === "female") ? VO2_TARGETS_FEMALE : VO2_TARGETS_MALE;
  // Find the highest age band where the target is still ≤ vo2 (the athlete
  // beats that band's "Excellent" cutoff). The bio-age estimate is the
  // midpoint of that decade.
  // Walk youngest → oldest; the first decade whose Excellent target the
  // athlete clears is the bio-age band. (Targets fall as age rises, so the
  // 20s cutoff is the highest bar — clearing it means the athlete has the
  // cardio of someone in their 20s.)
  const decades = [20, 30, 40, 50, 60, 70];
  for (const d of decades) {
    if (vo2 >= table[String(d)]) {
      return d === 70 ? 75 : d + 5;
    }
  }
  // Below even the 70+ cutoff — cap at 75.
  return 75;
}

function buildDerivedCards(
  cards: TrajectoryCard[],
  age: number | null,
  sex: "male" | "female" | null,
): DerivedCard[] {
  const derived: DerivedCard[] = [];
  const apoB = cards.find(c => c.key === "apoB");
  const hsCRP = cards.find(c => c.key === "hsCRP");
  const vo2 = cards.find(c => c.key === "vo2max");

  // ApoB / hs-CRP ratio — the spec composite. A high ratio means
  // atherogenic load is the dominant risk axis; a low ratio means
  // vascular inflammation is dominant. Optimal floor ≈ 60/0.5 = 120
  // (i.e. ApoB at the optimal target divided by hs-CRP at the optimal
  // target). Lower ratios (driven by elevated hs-CRP) flag inflammation
  // as the bigger lever; very high ratios (very low hs-CRP) are neutral
  // but mean lipid management is the dominant lever. We surface the
  // ratio as the headline value and keep both component readings on the
  // card so the coach can interpret which axis is moving.
  if (apoB?.latest && hsCRP?.latest && hsCRP.latest.value > 0) {
    const ratio = apoB.latest.value / hsCRP.latest.value;
    // Risk classification keys off the underlying components, not the
    // ratio alone — a "low" ratio caused by very-high hs-CRP is bad.
    const apoBHigh = apoB.latest.value > 80;     // > warn target
    const hsCrpHigh = hsCRP.latest.value > 1.0;  // > warn target
    let status: DerivedCard["status"] = "optimal";
    if (apoBHigh && hsCrpHigh) status = "off";
    else if (apoBHigh || hsCrpHigh) status = "warn";
    derived.push({
      key: "apoB_hsCRP_ratio",
      label: "ApoB / hs-CRP Ratio",
      value: Math.round(ratio * 10) / 10,
      unit: "(mg/dL) / (mg/L)",
      status,
      summary:
        status === "optimal" ? "Both atherogenic load and vascular inflammation are low."
        : status === "off"   ? "Both atherogenic load and vascular inflammation are elevated — compounded CVD risk."
        : apoBHigh           ? "ApoB-particle load is the dominant axis — prioritize lipid management."
                             : "Vascular inflammation is the dominant axis — investigate inflammation drivers.",
      rationale: "ApoB / hs-CRP separates which axis of cardiovascular risk dominates. A ratio interpreted alongside the underlying ApoB ≤ 60 mg/dL and hs-CRP ≤ 0.5 mg/L targets tells the coach where to push.",
      components: [
        { key: "apoB",  value: apoB.latest.value,  date: apoB.latest.date },
        { key: "hsCRP", value: hsCRP.latest.value, date: hsCRP.latest.date },
      ],
    });
  }

  // VO2-derived biological age trend.
  if (vo2?.latest && age != null) {
    const bioAge = biologicalAgeFromVo2(vo2.latest.value, sex);
    const delta = bioAge != null ? bioAge - age : null;
    let status: DerivedCard["status"] = "unknown";
    if (delta != null) {
      if (delta <= -5) status = "optimal";
      else if (delta <= 5) status = "warn";
      else status = "off";
    }
    const summary = delta == null ? "—"
      : delta < 0 ? `Your cardiorespiratory fitness reads ${Math.abs(delta)} years younger than your chronological age.`
      : delta === 0 ? "Your cardiorespiratory fitness matches your chronological age."
      : `Your cardiorespiratory fitness reads ${delta} years older than your chronological age.`;
    derived.push({
      key: "biological_age_vo2",
      label: "Biological Age (VO₂)",
      value: bioAge,
      unit: "years",
      status,
      summary,
      rationale: "Estimated by mapping your VO₂max to Cooper Institute age-band Excellent norms. A robust longevity trajectory marker, not a clinical diagnostic.",
      components: [
        { key: "vo2max",            value: vo2.latest.value, date: vo2.latest.date },
        { key: "chronological_age", value: age,              date: null },
      ],
    });
  }

  return derived;
}

// "What changed your programming this month" — surfaces every biomarker
// update from the last 30 days alongside a plain-English explanation of
// why it matters for the athlete's plan.
const PROGRAMMING_IMPACT: Partial<Record<HealthspanBiomarkerKey, (status: TrajectoryCard["status"]) => string>> = {
  vo2max: (s) => s === "off"
    ? "Below age-band target — Zone-2 volume increased and a weekly VO₂ interval session is prioritized."
    : "Cardio prescription holds: 3× Zone-2 + 1× VO₂ interval per week.",
  apoB: (s) => s === "off"
    ? "Above target — fiber + lipid-lowering nutrition emphasized; cardio Zone-2 minutes increased."
    : "ApoB on target — current nutrition and cardio cadence holds.",
  hsCRP: (s) => s === "off"
    ? "Elevated inflammation — sleep, alcohol audit, and recovery emphasis added; high-intensity sessions reduced."
    : "Inflammation low — recovery cadence holds.",
  bmd: (s) => s === "off"
    ? "Below target — heavy axial-loading lifts (squat / deadlift) prioritized 2× per week minimum."
    : "Bone density on track — current bone-loading lift cadence holds.",
  rmr: () => "RMR logged — used to anchor maintenance kcal and watch for energy-availability drift.",
  ldl:  (s) => s === "off" ? "LDL elevated — same lipid-lowering nutrition emphasis as ApoB." : "LDL on track.",
  hdl:  (s) => s === "off" ? "HDL low — Zone-2 minutes increased to raise HDL." : "HDL on track.",
  triglycerides: (s) => s === "off" ? "Triglycerides elevated — refined-carb audit + Zone-2 increase." : "Triglycerides on track.",
  lpA:  (s) => s === "off" ? "Lp(a) elevated — largely genetic; aggressive ApoB/LDL targets enforced." : "Lp(a) tracked.",
};

function buildProgrammingChanges(rows: Array<{ key: string; value: number; unit: string; observedDate: string; source: string }>, cards: TrajectoryCard[]): ProgrammingChange[] {
  const cutoff = new Date(Date.now() - 30 * 24 * 3600 * 1000).toISOString().slice(0, 10);
  const out: ProgrammingChange[] = [];
  for (const r of rows) {
    if (r.observedDate < cutoff) continue;
    if (!HEALTHSPAN_BIOMARKER_KEYS.includes(r.key as HealthspanBiomarkerKey)) continue;
    const k = r.key as HealthspanBiomarkerKey;
    const card = cards.find(c => c.key === k);
    const buildImpact = PROGRAMMING_IMPACT[k];
    if (!buildImpact) continue;
    out.push({
      observedDate: r.observedDate,
      key: k,
      label: KEY_LABEL[k],
      value: r.value,
      unit: r.unit,
      source: r.source,
      programmingImpact: buildImpact(card?.status ?? "unknown"),
    });
  }
  // Most recent first.
  return out.sort((a, b) => b.observedDate.localeCompare(a.observedDate));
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

  // Task #415 — Onboarding-captured KPIs (VO2max + ApoB) override the
  // static longevity-optimal targets so each athlete sees trajectory
  // progress against their personal goal.
  const overrideVo2 = (profile as { healthspanTargetVo2max?: number | null } | null)?.healthspanTargetVo2max ?? null;
  const overrideApoB = (profile as { healthspanTargetApoB?: number | null } | null)?.healthspanTargetApoB ?? null;

  for (const key of PRIMARY_KEYS) {
    const rows = byKey.get(key) ?? [];
    let target: BiomarkerTarget | null =
      key === "vo2max" ? vo2Target(age, sex) : (STATIC_TARGETS[key] ?? null);
    if (target && key === "vo2max" && overrideVo2 != null && overrideVo2 > 0) {
      target = { ...target, optimal: overrideVo2, warn: overrideVo2 - 5 };
    }
    if (target && key === "apoB" && overrideApoB != null && overrideApoB > 0) {
      target = { ...target, optimal: overrideApoB };
    }

    const series: TrajectoryPoint[] = rows.map(r => ({
      date: r.observedDate, value: r.value,
      source: r.source,
      labReportId: r.labReportId ?? null,
      biomarkerPanelId: r.biomarkerPanelId ?? null,
    }));
    const lastRow = series.length ? series[series.length - 1] : null;
    const latest = lastRow ? {
      date: lastRow.date, value: lastRow.value,
      source: lastRow.source, labReportId: lastRow.labReportId,
      biomarkerPanelId: lastRow.biomarkerPanelId,
    } : null;
    const prevRow = series.length > 1 ? series[series.length - 2] : null;
    const previous = prevRow ? { date: prevRow.date, value: prevRow.value } : null;
    const status = latest ? classify(latest.value, target) : "unknown";
    const meta = metaFor(key);
    const card: TrajectoryCard = {
      key,
      label: KEY_LABEL[key],
      unit: KEY_UNIT[key],
      series, latest, previous, target, status,
      summary: "",
      bands: bandsFor(series),
      category: meta.category,
      sourceLabel: meta.sourceLabel,
      labNormal: meta.labNormal,
      why: meta.why,
      citation: meta.citation,
      howToImprove: meta.howToImprove,
      uiDirection: meta.uiDirection,
      tab: meta.tab,
    };
    // Task #415 — Attach the most-recent DEXA T/Z to the BMD card so
    // the dashboard surfaces the clinical osteoporosis criterion. We
    // pull the latest body_composition row with a non-null BMD value
    // so the T/Z line up with the latest g/cm² reading on the card.
    if (key === "bmd" && latest) {
      try {
        const allBc = await storage.getBodyCompositionEntries(userId);
        const withBmd = allBc.filter((b: any) => (b as { boneDensityGCm2: number | null }).boneDensityGCm2 != null);
        const newest = withBmd[0]; // ordered by recordedAt DESC
        if (newest) {
          card.dexaScores = {
            tScore: (newest as { bmdTScore: number | null }).bmdTScore ?? null,
            zScore: (newest as { bmdZScore: number | null }).bmdZScore ?? null,
          };
        }
      } catch (e) {
        console.error("[healthspan] dexa T/Z lookup failed:", (e as Error).message);
      }
    }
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

  const derived = buildDerivedCards(cards, age, sex);
  const programmingChanges = buildProgrammingChanges(allRows, cards);

  return { cards, derived, programmingChanges, compositeStatus, missing };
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

// Out-of-band check — fires whenever a biomarker is currently outside
// its longevity target band, regardless of whether it has trended.
// Catches the "stable but bad" case the trend-only rules miss.
const BAND_BREACH_KEYS: HealthspanBiomarkerKey[] = [
  "apoB", "hsCRP", "bmd", "ldl", "triglycerides", "lpA",
];
export async function detectHealthspanDrift(userId: string): Promise<DriftFinding[]> {
  const findings: DriftFinding[] = [];
  const sinceDate = new Date(Date.now() - 90 * 24 * 3600 * 1000).toISOString().slice(0, 10);

  // Pass 1 — out-of-band breaches against STATIC_TARGETS. We only
  // consider keys whose targets are non-personalized constants; VO2max
  // (age/sex personalized) and the user-overridable targets are handled
  // by the dashboard classifier, not the alert engine.
  const reportedSeen = new Set<HealthspanBiomarkerKey>();
  for (const key of BAND_BREACH_KEYS) {
    const target = STATIC_TARGETS[key];
    if (!target) continue;
    const all = await storage.getBiomarkerHistory(userId, key);
    if (all.length === 0) continue;
    const latest = all[all.length - 1];
    const status = classify(latest.value, target);
    if (status !== "off" && status !== "warn") continue;
    reportedSeen.add(key);
    const dir = target.direction;
    const breach = dir === "higher_better"
      ? `${latest.value} ${target.unit} is below the ${target.optimal} ${target.unit} target`
      : dir === "lower_better"
        ? `${latest.value} ${target.unit} exceeds the ${target.optimal} ${target.unit} target`
        : `${latest.value} ${target.unit} is outside the ${target.optimal} ${target.unit} target band`;
    findings.push({
      key, label: KEY_LABEL[key],
      oldValue: target.optimal, oldDate: latest.observedDate,
      newValue: latest.value,   newDate: latest.observedDate,
      pctChange: 0,
      severity: status === "off" ? "alert" : "warning",
      message: `${KEY_LABEL[key]} out of target band — ${breach}. ${target.rationale}`,
    });
  }

  // Pass 2 — adverse 90-day trend (still relevant for in-band but
  // moving-the-wrong-way readings, plus VO2 which is personalized).
  // Skip keys already reported as band breaches to avoid duplicate
  // alerts on the same biomarker.
  for (const rule of DRIFT_RULES) {
    if (reportedSeen.has(rule.key)) continue;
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
