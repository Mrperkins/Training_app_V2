/** Display persisted restrictions without inferring a medical diagnosis or changing a plan. */
export function getCoachPlanRestriction(state: {
  activeSubProgramKey?: string | null;
  activeSubProgramLabel?: string | null;
  activeSubProgramTags?: string[];
  forcedRestUntil?: string | null;
} | null | undefined, now = Date.now()): string | null {
  if (!state) return null;
  if (state.forcedRestUntil && new Date(state.forcedRestUntil).getTime() > now) {
    return "Rest restriction active — review before training";
  }
  if (state.activeSubProgramKey?.startsWith("_guard.") || state.activeSubProgramTags?.includes("safety")) {
    return `Training restriction active: ${state.activeSubProgramLabel || "Review active block"}`;
  }
  return null;
}
