// UI density mode — "simple" trims the experience for casual/beginner users
// (4-tab nav, advanced surfaces tucked into the menu), "pro" is the full app.
// Pure + shared so the nav, profile toggle, and tests all agree.

export type UiMode = "simple" | "pro";

/** Resolve the effective UI mode. An explicit user choice wins; otherwise we
 * default from training experience (beginners start simple) and fall back to
 * simple for brand-new users so the first impression is calm, not a cockpit. */
export function resolveUiMode(uiMode?: string | null, trainingExperience?: string | null): UiMode {
  if (uiMode === "simple" || uiMode === "pro") return uiMode;
  if (trainingExperience === "intermediate" || trainingExperience === "advanced") return "pro";
  return "simple";
}

export const UI_MODE_LABELS: Record<UiMode, string> = {
  simple: "Simple",
  pro: "Pro",
};
