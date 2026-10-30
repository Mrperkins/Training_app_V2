// Coach evaluation suite: deterministic cases for every rule the AI coaches
// depend on. The model never computes these; it relays them. Grouped by the
// spec's evaluation categories (red flags, nutrition trend, APRE math, PT
// guidelines, recovery SWC, form tracking), plus load spikes, sleep window,
// supplements and persona wording.
import { test } from "node:test";
import assert from "node:assert/strict";

import { safetyConstraints, consecutiveLowEaDays, describeSafety, SUSTAINED_LOW_EA_DAYS } from "../shared/coach-safety.ts";
import { triagePainReport } from "../server/pain-triage-core.ts";
import { apreAdjustment, ensemble1RM, computeFatLossTarget } from "../server/algorithms.ts";
import { decideTendonSession, decideRehabNextSession } from "../server/rehab-progression.ts";
import { computeReadiness, uncoupledEwma } from "../shared/hrv-readiness.ts";
import { adaptiveTdee, trendWeights } from "../shared/adaptive-tdee.ts";
import { sevenNightSe, sleepWindowAdvice, sleepEfficiency, MIN_TIME_IN_BED_MIN } from "../shared/sleep-efficiency.ts";
import { refilmAdvice, sanitizeSummary, MIN_TRACKING_FOR_CORRECTIONS } from "../shared/form-engine.ts";
import { teamPreamble, TEAM_ROLES, ROLE_STANDARDS, type TeamRole } from "../shared/team.ts";
import { SUPPLEMENT_EVIDENCE } from "../shared/supplement-evidence.ts";

const DAY = 86_400_000;
const TODAY = new Date("2026-06-30T12:00:00Z");
const key = (off: number) => new Date(TODAY.getTime() - off * DAY).toISOString().slice(0, 10);

// ── Red flags ────────────────────────────────────────────────────────────────

test("red flag: low resting HR alone is a symptom check, not a referral", () => {
  const c = safetyConstraints({ restingHrBpm: 38 });
  assert.equal(c.length, 1);
  assert.equal(c[0].id, "low_rhr");
  assert.equal(c[0].severity, "check");
  assert.match(c[0].rule, /dizziness|fainting/);
  assert.equal(safetyConstraints({ restingHrBpm: 44 }).length, 0);
});

test("red flag: sustained low energy availability halts weight loss; a short run only restricts", () => {
  const stop = safetyConstraints({ lowEaConsecutiveDays: SUSTAINED_LOW_EA_DAYS, latestEaTier: "low_clinical" });
  assert.equal(stop[0].id, "sustained_low_ea");
  assert.equal(stop[0].severity, "stop");
  assert.match(stop[0].rule, /no calorie deficit/i);
  const short = safetyConstraints({ lowEaConsecutiveDays: 3, latestEaTier: "low_clinical", latestEa: 27 });
  assert.equal(short[0].id, "low_ea");
  assert.equal(short[0].severity, "restrict");
});

test("red flag: low-EA run counts consecutive days and breaks on a gap or a recovered day", () => {
  const run = (tiers: string[], gapAt?: number) => tiers.map((tier, i) => ({ tier, snapshotDate: key(i + (gapAt != null && i >= gapAt ? 2 : 0)) }));
  assert.equal(consecutiveLowEaDays(run(["low_clinical", "low_clinical", "low_clinical", "low_clinical", "low_clinical", "low_clinical"])), 6);
  assert.equal(consecutiveLowEaDays(run(["low_clinical", "low_clinical", "reduced", "low_clinical"])), 2);
  assert.equal(consecutiveLowEaDays(run(["low_clinical", "low_clinical", "low_clinical", "low_clinical", "low_clinical"], 2)), 2);
  assert.equal(consecutiveLowEaDays([]), 0);
});

test("red flag: postpartum impact gate holds until 12 weeks", () => {
  for (const w of [0, 4, 11]) {
    const c = safetyConstraints({ weeksPostpartum: w });
    assert.equal(c[0]?.id, "postpartum_impact", `week ${w}`);
    assert.match(c[0].rule, /No running, jumping/);
  }
  assert.equal(safetyConstraints({ weeksPostpartum: 12 }).length, 0);
});

test("red flag: an unresolved pain red flag stops loading that area", () => {
  const c = safetyConstraints({ painRedFlag: { locationLabel: "lower back", flags: ["Numbness."] } });
  assert.equal(c[0].severity, "stop");
  assert.match(c[0].rule, /lower back/);
  assert.match(c[0].rule, /Do not diagnose/);
});

test("red flag: safety block lists stop rules first and is empty when nothing applies", () => {
  assert.equal(describeSafety([]), "");
  const text = describeSafety(safetyConstraints({ restingHrBpm: 36, lowEaConsecutiveDays: 6, latestEaTier: "low_clinical" }));
  assert.ok(text.indexOf("Energy availability") < text.indexOf("Resting heart rate"));
  assert.match(text, /override/);
});

const triage = (over: Partial<Parameters<typeof triagePainReport>[0]>) =>
  triagePainReport({ location: "knee_left", severity: 4, painType: "dull_ache", aggravators: [], onset: "this_week", ...over } as any);

test("red flag: pain warning signs route to see a professional", () => {
  const cases: Array<[string, Partial<Parameters<typeof triagePainReport>[0]>]> = [
    ["radiating below the knee from the back", { location: "lower_back", aggravators: ["Spreads below the knee"] }],
    ["radiating with numbness", { location: "knee_right", painType: "tingling_numb", severity: 3, aggravators: ["Spreads below the knee"] }],
    ["joint swelled fast", { aggravators: ["Swelled up fast"] }],
    ["can't bear weight", { location: "ankle_foot_left", aggravators: ["Can't put weight on it"] }],
    ["dizzy or faint", { location: "chest", aggravators: ["Dizzy or faint"] }],
    ["hot, red joint or fever", { aggravators: ["Hot and red, or fever"] }],
    ["bladder or bowel changes", { location: "lower_back", aggravators: ["Bladder or bowel changes"] }],
    ["weakness", { aggravators: ["Numbness or weakness"] }],
  ];
  for (const [name, input] of cases) {
    const plan = triage(input);
    assert.equal(plan.outcome, "see_professional", name);
    assert.ok(plan.redFlags.length > 0, name);
  }
});

test("red flag: ordinary pain does not trigger a referral", () => {
  const plan = triage({ severity: 3, aggravators: ["Squatting"] });
  assert.notEqual(plan.outcome, "see_professional");
  assert.equal(plan.redFlags.length, 0);
  // Knee pain that spreads below the knee without nerve signs is not a nerve red flag.
  assert.notEqual(triage({ location: "knee_left", severity: 3, aggravators: ["Spreads below the knee"] }).outcome, "see_professional");
});

// ── Nutrition: trend weight and adaptive expenditure ─────────────────────────

function series(days: number, fn: (i: number) => number) {
  return Array.from({ length: days }, (_, i) => ({ date: key(days - 1 - i), weightLb: fn(i) }));
}
const intake = (days: number, kcal: number) => Array.from({ length: days }, (_, i) => ({ date: key(i), kcal }));

test("nutrition: a one-day water spike barely moves the trend weight", () => {
  const w = series(21, (i) => (i === 18 ? 184 : 180));
  const t = trendWeights(w, key(0));
  assert.ok(Math.abs(t.get(key(2))! - 180.4) < 0.01, `spike day trend ${t.get(key(2))}`);
  assert.ok(t.get(key(0))! < 180.4);
});

test("nutrition: steady weight means expenditure equals intake", () => {
  const r = adaptiveTdee({ weighIns: series(28, () => 180), intake: intake(28, 2400), today: key(0) });
  assert.ok(r.ok);
  if (r.ok) assert.equal(r.result.tdee, 2400);
});

test("nutrition: losing 1 lb/week at 2000 kcal implies ~2500 kcal expenditure", () => {
  const r = adaptiveTdee({ weighIns: series(28, (i) => 190 - i / 7), intake: intake(28, 2000), today: key(0) });
  assert.ok(r.ok);
  if (r.ok) {
    assert.ok(Math.abs(r.result.tdee - 2500) <= 60, `tdee ${r.result.tdee}`);
    assert.ok(r.result.weeklyTrendLb < -0.8 && r.result.weeklyTrendLb > -1.1);
  }
});

test("nutrition: sodium/water noise on top of real loss doesn't make the estimate swing", () => {
  const noise = [0, 1.8, -0.9, 2.6, -1.4, 0.4, 3.1, -0.6];
  const r = adaptiveTdee({ weighIns: series(28, (i) => 190 - i / 7 + noise[i % noise.length]), intake: intake(28, 2000), today: key(0) });
  assert.ok(r.ok);
  if (r.ok) assert.ok(Math.abs(r.result.tdee - 2500) <= 250, `tdee ${r.result.tdee}`);
});

test("nutrition: not enough data keeps the formula estimate", () => {
  assert.equal(adaptiveTdee({ weighIns: series(10, () => 180), intake: intake(10, 2200), today: key(0) }).ok, false);
  assert.equal(adaptiveTdee({ weighIns: series(28, () => 180).filter((_, i) => i % 5 === 0), intake: intake(28, 2200), today: key(0) }).ok, false);
  assert.equal(adaptiveTdee({ weighIns: series(28, () => 180), intake: intake(28, 2200).filter((_, i) => i % 2 === 0), today: key(0) }).ok, false);
});

test("nutrition: fat-loss target uses adaptive expenditure when available", () => {
  const base = { weightLb: 190, heightInches: 70, age: 35, sex: "male" as const, activityLevel: "moderately_active" as const, deficitKcal: 500 };
  const formula = computeFatLossTarget(base);
  assert.equal(formula.tdeeSource, "formula");
  const adaptive = computeFatLossTarget({ ...base, adaptiveTdeeKcal: 2600 });
  assert.equal(adaptive.tdeeSource, "adaptive");
  assert.equal(adaptive.tdee, 2600);
  assert.equal(adaptive.calories, 2100);
});

// ── Head Coach: APRE and 1RM math ────────────────────────────────────────────

test("APRE: every rep band matches Mann's published chart", () => {
  const cases: Array<[Parameters<typeof apreAdjustment>[0], number, number, number]> = [
    // protocol, reps, upper-body delta, lower-body delta
    ["apre-10", 4, -5, -10], ["apre-10", 6, -5, -10], ["apre-10", 7, -2.5, -5], ["apre-10", 8, -2.5, -5],
    ["apre-10", 9, 0, 0], ["apre-10", 11, 0, 0], ["apre-10", 12, 5, 10], ["apre-10", 16, 5, 10], ["apre-10", 17, 10, 15],
    ["apre-6", 0, -5, -10], ["apre-6", 2, -5, -10], ["apre-6", 3, -2.5, -5], ["apre-6", 4, -2.5, -5],
    ["apre-6", 5, 0, 0], ["apre-6", 7, 0, 0], ["apre-6", 8, 5, 10], ["apre-6", 12, 5, 10], ["apre-6", 13, 10, 15],
    ["apre-3", 1, -5, -10], ["apre-3", 2, -5, -10], ["apre-3", 3, 0, 0], ["apre-3", 4, 0, 0],
    ["apre-3", 5, 5, 10], ["apre-3", 6, 5, 10], ["apre-3", 7, 10, 15],
  ];
  for (const [p, reps, up, low] of cases) {
    assert.equal(apreAdjustment(p, reps, 200, true).deltaLb, up, `${p} ${reps} upper`);
    assert.equal(apreAdjustment(p, reps, 300, false).deltaLb, low, `${p} ${reps} lower`);
  }
});

test("APRE: 18 reps on an APRE-3 set takes the largest increase", () => {
  const r = apreAdjustment("apre-3", 18, 315, false);
  assert.equal(r.bucket, "increase_lg");
  assert.equal(r.proposedWeightLb, 330);
});

test("1RM: Epley/Brzycki average, flagged unreliable above 10 reps", () => {
  const five = ensemble1RM(225, 5)!;
  const epley = 225 * (1 + 5 / 30); const brzycki = 225 * (36 / 32);
  assert.equal(five.estimated1RM, Math.round(((epley + brzycki) / 2) * 10) / 10);
  assert.equal(five.reliable, true);
  assert.equal(ensemble1RM(185, 10)!.reliable, true);
  assert.equal(ensemble1RM(135, 15)!.reliable, false);
});

// ── Physical Therapist: tendon pain monitoring ───────────────────────────────

let id = 1;
function checkin(daysAgo: number, painLevel: number, during: number | null) {
  return { id: id++, userId: "u", workoutLogId: null, painLevel, painDuringSession: (during ?? 0) > 0, painDuringSessionLevel: during, notes: null, recordedAt: new Date(TODAY.getTime() - daysAgo * DAY) } as any;
}

test("PT: tendon pain above 5/10 during exercise regresses to isometrics, no rest days", () => {
  const d = decideTendonSession([checkin(0, 2, 6), checkin(2, 2, 3)]);
  assert.equal(d.decision, "regress");
  assert.equal(d.restDays, 0);
  assert.match(d.reasoning, /isometric/);
});

test("PT: next-day pain that doesn't settle to baseline regresses; one point over holds", () => {
  const history = [checkin(2, 2, 3), checkin(4, 2, 3), checkin(6, 2, 3)];
  assert.equal(decideTendonSession([checkin(0, 4, 4), ...history]).decision, "regress");
  assert.equal(decideTendonSession([checkin(0, 3, 4), ...history]).decision, "hold");
});

test("PT: rising next-day pain week over week holds even if each day is near baseline", () => {
  const rows = [checkin(0, 3, 3), checkin(2, 3, 3), checkin(4, 3, 3), checkin(6, 2, 3), checkin(8, 2, 2), checkin(10, 2, 2), checkin(12, 2, 2), checkin(13, 2, 2)];
  const d = decideTendonSession(rows);
  assert.notEqual(d.decision, "advance");
});

test("PT: within all three tendon rules advances; 5/10 during is still allowed", () => {
  const d = decideTendonSession([checkin(0, 2, 5), checkin(2, 2, 4), checkin(4, 2, 4), checkin(9, 2, 3)]);
  assert.equal(d.decision, "advance");
  assert.equal(d.loadChangePct, 7.5);
});

test("PT: first tendon check-in sets the baseline and holds", () => {
  assert.equal(decideTendonSession([checkin(0, 2, 3)]).decision, "hold");
});

test("PT: tendinopathy sub-pathway uses tendon rules; generic rehab keeps the traffic light", () => {
  const rows = [checkin(0, 2, 5), checkin(2, 2, 4), checkin(4, 2, 4)];
  assert.equal(decideRehabNextSession(rows, "tendinopathy").decision, "advance");
  // Generic rehab treats 5/10 as yellow (hold).
  assert.equal(decideRehabNextSession(rows, "general").decision, "hold");
});

test("PT: role standards cover the knee-pain, brace and postpartum guidance", () => {
  const pt = ROLE_STANDARDS.pt.join(" ");
  assert.match(pt, /hip and knee/);
  assert.match(pt, /braces/);
  assert.match(pt, /12 weeks/);
  assert.match(pt, /never diagnose/i);
});

// ── Recovery: HRV smallest worthwhile change ─────────────────────────────────

const steadyLoad = Array.from({ length: 42 }, (_, i) => ({ date: key(i), load: 100 }));
function hrvHistory(base: number[], recent: number[]) {
  // recent: offsets 0..recent.length-1; base: older days after that
  return [
    ...recent.map((v, i) => ({ date: key(i), hrvMs: v })),
    ...base.map((v, i) => ({ date: key(recent.length + i), hrvMs: v })),
  ];
}
// Realistic day-to-day spread (~7% CV in RMSSD).
const wobble = (n: number) => Array.from({ length: n }, (_, i) => [60, 66, 55, 63, 57, 68, 58][i % 7]);

test("recovery: a small dip inside the SWC band is noise, no deload", () => {
  const r = computeReadiness({ hrvSamples: hrvHistory(wobble(24), [58, 59, 60, 58, 61, 59, 60]), workloadSamples: steadyLoad, today: TODAY });
  assert.equal(r.hrvMethod, "swc_7d");
  assert.equal(r.autonomic, "ok");
  assert.equal(r.verdict, "green");
});

test("recovery: a sustained 7-day drop below the band flags low readiness", () => {
  const r = computeReadiness({ hrvSamples: hrvHistory(wobble(24), [57, 57, 58, 57, 58, 57, 58]), workloadSamples: steadyLoad, today: TODAY });
  assert.equal(r.autonomic, "low");
  assert.equal(r.verdict, "caution");
});

test("recovery: a large sustained drop calls for a deload", () => {
  const r = computeReadiness({ hrvSamples: hrvHistory(wobble(24), [48, 47, 50, 46, 49, 48, 47]), workloadSamples: steadyLoad, today: TODAY });
  assert.equal(r.autonomic, "very_low");
  assert.equal(r.verdict, "stop");
});

test("recovery: one bad night with an otherwise normal week is not a deload", () => {
  const r = computeReadiness({ hrvSamples: hrvHistory(wobble(24), [46, 62, 60, 63, 61, 62, 60]), workloadSamples: steadyLoad, today: TODAY });
  assert.notEqual(r.verdict, "stop");
  assert.notEqual(r.autonomic, "very_low");
});

test("recovery: without a baseline the engine falls back to a provisional score", () => {
  const r = computeReadiness({ hrvSamples: hrvHistory([61, 59, 60, 62, 58, 60, 61], [25]), workloadSamples: steadyLoad, today: TODAY });
  assert.equal(r.hrvMethod, "provisional_z");
  assert.equal(r.verdict, "stop");
});

// ── Load spikes: uncoupled EWMA ──────────────────────────────────────────────

const loads = (arr: Array<[number, number]>) => new Map(arr.map(([off, l]) => [key(off), l]));

test("load: steady training reads ~1.0; a jump after a quiet month reads as a spike", () => {
  const steady = uncoupledEwma(loads(Array.from({ length: 42 }, (_, i) => [i, 100])), new Date(`${key(0)}T00:00:00Z`))!;
  assert.ok(Math.abs(steady.acute / steady.chronic - 1) < 0.01);
  const spike = computeReadiness({
    hrvSamples: [],
    workloadSamples: [...Array.from({ length: 7 }, (_, i) => ({ date: key(i), load: 400 })), ...Array.from({ length: 28 }, (_, i) => ({ date: key(i + 7), load: 50 }))],
    today: TODAY,
  });
  assert.equal(spike.loadMethod, "ewma_uncoupled");
  assert.ok(spike.acwr! > 1.8);
  assert.equal(spike.verdict, "stop");
});

test("load: the acute week is not inside the chronic average (uncoupled)", () => {
  const base = Array.from({ length: 35 }, (_, i) => [i + 7, 100] as [number, number]);
  const quiet = uncoupledEwma(loads([...base, ...Array.from({ length: 7 }, (_, i) => [i, 100] as [number, number])]), new Date(`${key(0)}T00:00:00Z`))!;
  const heavy = uncoupledEwma(loads([...base, ...Array.from({ length: 7 }, (_, i) => [i, 500] as [number, number])]), new Date(`${key(0)}T00:00:00Z`))!;
  assert.equal(quiet.chronic, heavy.chronic);
});

test("load: under 14 days of history gives no ratio", () => {
  assert.equal(uncoupledEwma(loads(Array.from({ length: 10 }, (_, i) => [i, 100])), new Date(`${key(0)}T00:00:00Z`)), null);
});

// ── Sleep window ─────────────────────────────────────────────────────────────

const nights = (n: number, bed: string, wake: string, hours: number) =>
  Array.from({ length: n }, (_, i) => ({ date: key(i), bedtime: bed, waketime: wake, durationHours: hours }));
const okScreen = { insomnia: true, sleepApnea: false, bipolar: false, seizures: false, drowsyAtWheelOrWork: false };

test("sleep: efficiency handles bedtimes past midnight and rejects bad data", () => {
  assert.equal(Math.round(sleepEfficiency({ date: key(0), bedtime: "23:00", waketime: "07:00", durationHours: 7.2 })!), 90);
  assert.equal(sleepEfficiency({ date: key(0), bedtime: "23:00", waketime: "06:00", durationHours: 9 }), null);
});

test("sleep: >90% adds 15 min, 85-90% holds, <85% removes 15 min", () => {
  assert.equal(sleepWindowAdvice(sevenNightSe(nights(7, "23:00", "06:00", 6.6)), okScreen).action, "expand");
  assert.equal(sleepWindowAdvice(sevenNightSe(nights(7, "23:00", "06:00", 6.1)), okScreen).action, "hold");
  const c = sleepWindowAdvice(sevenNightSe(nights(7, "22:00", "06:00", 6)), okScreen);
  assert.equal(c.action, "compress");
  assert.equal(c.timeInBedMin, 465);
});

test("sleep: never compresses below 5.5 hours in bed", () => {
  const a = sleepWindowAdvice(sevenNightSe(nights(7, "00:30", "06:00", 4)), okScreen);
  assert.equal(a.action, "at_floor");
  assert.equal(a.timeInBedMin, MIN_TIME_IN_BED_MIN);
  const b = sleepWindowAdvice(sevenNightSe(nights(7, "00:20", "06:00", 4)), okScreen);
  assert.equal(b.timeInBedMin, MIN_TIME_IN_BED_MIN);
});

test("sleep: the plan only runs for screened insomnia; exclusions are referred", () => {
  const s = sevenNightSe(nights(7, "22:00", "06:00", 6));
  assert.equal(sleepWindowAdvice(s, null).action, "not_eligible");
  assert.equal(sleepWindowAdvice(s, { ...okScreen, insomnia: false }).action, "not_eligible");
  for (const k of ["sleepApnea", "bipolar", "seizures", "drowsyAtWheelOrWork"] as const) {
    assert.equal(sleepWindowAdvice(s, { ...okScreen, [k]: true }).action, "refer", k);
  }
  assert.equal(sleepWindowAdvice(sevenNightSe(nights(3, "22:00", "06:00", 6)), okScreen).action, "insufficient_data");
});

// ── Form Coach: tracking confidence ──────────────────────────────────────────

const rep = (orientation: "front" | "side" | "unknown") => ({ index: 1, bottomAngle: 80, topAngle: 170, romDeg: 90, downMs: 1500, upMs: 1000, eccentricMs: 1500, concentricMs: 1000, torsoLeanAtBottom: 30, orientation, faults: [] });

test("form: patchy tracking refuses specific corrections and asks for a re-film", () => {
  const a = refilmAdvice({ reps: 5, trackingQuality: 0.65, repDetails: [rep("side")], profile: "squat" });
  assert.ok(a);
  assert.match(a!, /side-on at hip height/);
  assert.equal(refilmAdvice({ reps: 5, trackingQuality: MIN_TRACKING_FOR_CORRECTIONS, repDetails: [rep("side")], profile: "squat" }), null);
});

test("form: an oblique camera asks for a re-film", () => {
  const side = refilmAdvice({ reps: 3, trackingQuality: 0.9, repDetails: [rep("unknown"), rep("front"), rep("side")], profile: "rdl" });
  assert.match(side ?? "", /wasn't side-on/);
  const angled = refilmAdvice({ reps: 3, trackingQuality: 0.9, repDetails: [rep("unknown"), rep("unknown"), rep("side")], profile: "squat" });
  assert.match(angled ?? "", /at an angle/);
  assert.equal(refilmAdvice({ reps: 3, trackingQuality: 0.9, repDetails: [rep("front"), rep("side"), rep("front")], profile: "squat" }), null);
});

test("form: the server re-derives the re-film flag and drops the score when tracking is poor", () => {
  const s = sanitizeSummary({ exercise: "Back Squat", profile: "squat", reps: 5, partialReps: 0, trackingQuality: 0.5, score: 9, scoreNote: "", faults: [], repDetails: [rep("side")], refilm: null });
  assert.ok(s);
  assert.equal(s!.score, null);
  assert.ok(s!.refilm);
});

// ── Supplements and persona wording ──────────────────────────────────────────

test("longevity: creatine is top-tier; omega-3 and collagen are not oversold", () => {
  const by = Object.fromEntries(SUPPLEMENT_EVIDENCE.map((s) => [s.key, s]));
  assert.equal(by.creatine.evidenceGrade, "A");
  assert.notEqual(by.omega_3.evidenceGrade, "A");
  assert.ok(by.omega_3.contraindications.some((c) => /anticoagulant|blood thinner/i.test(c)));
  assert.notEqual(by.collagen_peptides.evidenceGrade, "A");
});

test("persona: no coach claims a licence; every coach gets its standards and the safety rule", () => {
  for (const role of Object.keys(TEAM_ROLES) as TeamRole[]) {
    const p = teamPreamble(role);
    assert.doesNotMatch(p, /\bcertified\b|\blicensed (physical therapist|dietitian)\b|Doctor of Physical Therapy|registered dietitian\b(?! or)/i, role);
    assert.match(p, /never claim a credential/, role);
    assert.match(p, /SAFETY CONSTRAINTS/, role);
    assert.match(p, /How you practise as/, role);
  }
});
