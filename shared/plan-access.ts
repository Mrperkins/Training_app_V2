/**
 * What each athlete plan includes, as the pricing page sells it
 * (client/src/pages/pricing.tsx). The server refuses the requests in
 * PLAN_GATES and the app shows a plan card in their place. Before 2026-12-25
 * nothing was refused: an account whose trial had ended kept every feature.
 *
 * Free keeps: logging, rest timers, the exercise library, 1RM estimates,
 * program import, form checks and coaching chat (each with its own allowance),
 * plus everything the pricing page never sells: recovery, hydration,
 * supplements, body check-ins, pain reports, safety screens. Reading and
 * deleting your own meals, and the full data export, never need a plan.
 */
export type PlanFeature = "nutrition" | "records" | "analytics" | "ai_programs" | "recomp";
export type PaidPlan = "starter" | "pro";

export const PLAN_FEATURES: Record<PlanFeature, { plan: PaidPlan; title: string; body: string }> = {
  nutrition: { plan: "starter", title: "Nutrition and macro tracking", body: "Log meals, scan barcodes and see your calories and macros against your targets." },
  records: { plan: "starter", title: "Personal records and history", body: "Every best lift and every past session, in one place. What you've logged is saved either way." },
  analytics: { plan: "pro", title: "Analytics and weekly report cards", body: "Strength trends, weekly sets by muscle and a graded report on your week." },
  ai_programs: { plan: "pro", title: "AI-written programs", body: "A full program written for your goal, schedule and equipment." },
  recomp: { plan: "pro", title: "Body Recomp Quest", body: "Track muscle gained against fat lost, with milestones along the way." },
};

const RANK: Record<string, number> = { free: 0, starter: 1, pro: 2, elite: 3, lifetime: 3 };
const rank = (tier: string | null | undefined) => RANK[tier ?? "free"] ?? 0;

export function planIncludes(tier: string | null | undefined, feature: PlanFeature): boolean {
  return rank(tier) >= rank(PLAN_FEATURES[feature].plan);
}

/** The better of an athlete's own plan and what her coach's branded app includes. */
export function effectiveTier(own: string | null | undefined, coversPro: boolean): string {
  return coversPro && rank(own) < rank("pro") ? "pro" : own || "free";
}

/** Which switch in a coach's branded app (shared/white-label.ts) turns a paid feature off. Records and analytics have none. */
export const COACH_SWITCH: Partial<Record<PlanFeature, "nutrition" | "ai_programs">> = {
  nutrition: "nutrition", recomp: "nutrition", ai_programs: "ai_programs",
};

const WRITE = ["POST", "PUT", "PATCH"];
export const PLAN_GATES: ReadonlyArray<{ methods: readonly string[]; path: RegExp; feature: PlanFeature }> = [
  { methods: WRITE, path: /^\/api\/nutrition-logs$/, feature: "nutrition" },
  { methods: ["GET", "POST"], path: /^\/api\/foods\//, feature: "nutrition" },
  { methods: WRITE, path: /^\/api\/nutrition\/(photo-analyze|meal-plan|shopping-list(\/from-plan)?|dietitian\/message)$/, feature: "nutrition" },
  { methods: ["GET"], path: /^\/api\/nutrition\/(micros|week-summary|quick-add)$/, feature: "nutrition" },
  { methods: ["GET"], path: /^\/api\/(personal-records|activity)$/, feature: "records" },
  { methods: ["GET"], path: /^\/api\/(volume-analytics|report-card)$/, feature: "analytics" },
  { methods: ["POST"], path: /^\/api\/ai-program\/(generate|save)$/, feature: "ai_programs" },
  { methods: ["GET", "POST"], path: /^\/api\/recomp-(snapshots|stats)$/, feature: "recomp" },
];

export function gateFor(method: string, path: string): PlanFeature | null {
  const clean = path.replace(/\/+$/, "").toLowerCase();
  return PLAN_GATES.find((g) => g.methods.includes(method) && g.path.test(clean))?.feature ?? null;
}
