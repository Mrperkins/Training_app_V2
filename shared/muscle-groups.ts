/**
 * shared/muscle-groups.ts
 *
 * Muscle Groups module. See AUDIT_REPORT.md for the pre-launch audit
 * notes that cover this file.
 */

/**
 * Canonical list of muscle groups used by the exercise catalog.
 *
 * This is the single source of truth for:
 *   - Which muscle-group keys exist (matches the `muscle_group` text column on
 *     the `exercises` table — see `shared/schema.ts`).
 *   - The human-readable label shown in UI.
 *   - The hero image URL shown next to an exercise on the workout / library
 *     screens.
 *
 * Adding a new muscle group requires editing only this file. Both the server
 * and the client import from here, so a new key automatically flows through to
 * both layers — no more hardcoded fallbacks to a default image.
 *
 * Image URLs resolve to files in `client/public/muscle-groups/` so the same
 * URL is valid in the browser and (for any future server-side composition such
 * as email templates or push notifications) when prefixed with the app origin.
 */

export interface MuscleGroupMeta {
  /** Display label shown in UI (Title Case). */
  displayName: string;
  /** Public URL of the hero image (served from `client/public`). */
  imageUrl: string;
}

const IMAGE_BASE = "/muscle-groups";
export const MUSCLE_GROUPS = {
  chest:      { displayName: "Chest",      imageUrl: `${IMAGE_BASE}/chest.webp` },
  back:       { displayName: "Back",       imageUrl: `${IMAGE_BASE}/back.webp` },
  shoulders:  { displayName: "Shoulders",  imageUrl: `${IMAGE_BASE}/shoulders.webp` },
  biceps:     { displayName: "Biceps",     imageUrl: `${IMAGE_BASE}/biceps.webp` },
  triceps:    { displayName: "Triceps",    imageUrl: `${IMAGE_BASE}/triceps.webp` },
  quads:      { displayName: "Quads",      imageUrl: `${IMAGE_BASE}/quads.webp` },
  hamstrings: { displayName: "Hamstrings", imageUrl: `${IMAGE_BASE}/hamstrings.webp` },
  glutes:     { displayName: "Glutes",     imageUrl: `${IMAGE_BASE}/glutes.webp` },
  calves:     { displayName: "Calves",     imageUrl: `${IMAGE_BASE}/calves.webp` },
  core:       { displayName: "Core",       imageUrl: `${IMAGE_BASE}/core.webp` },
  traps:      { displayName: "Traps",      imageUrl: `${IMAGE_BASE}/traps.webp` },
  // No dedicated forearms hero image; the default art is used as fallback.
  forearms:   { displayName: "Forearms",   imageUrl: `${IMAGE_BASE}/default.webp` },
  full_body:  { displayName: "Full Body",  imageUrl: `${IMAGE_BASE}/default.webp` },
} as const satisfies Record<string, MuscleGroupMeta>;
export type MuscleGroupKey = keyof typeof MUSCLE_GROUPS;
export const MUSCLE_GROUP_KEYS = Object.keys(MUSCLE_GROUPS) as MuscleGroupKey[];

const DEFAULT_IMAGE_URL = MUSCLE_GROUPS.full_body.imageUrl;

function normalize(raw: string | null | undefined): string {
  return (raw ?? "").trim().toLowerCase().replace(/\s+/g, "_").replace(/-/g, "_");
}

/**
 * Returns the canonical muscle-group key for a raw value, or `null` if the
 * value isn't a known group. Accepts variations like "Chest", "full body",
 * "Full-Body" — the schema column is plain text so callers may receive any
 * casing/whitespace.
 */
export function resolveMuscleGroup(raw: string | null | undefined): MuscleGroupKey | null {
  const key = normalize(raw);
  return key in MUSCLE_GROUPS ? (key as MuscleGroupKey) : null;
}

/**
 * Returns the hero image URL for a muscle group, falling back to the default
 * image when the group isn't recognized.
 */
export function getMuscleGroupImageUrl(raw: string | null | undefined): string {
  const key = resolveMuscleGroup(raw);
  return key ? MUSCLE_GROUPS[key].imageUrl : DEFAULT_IMAGE_URL;
}

/**
 * Returns the display label for a muscle group. For unrecognized keys, falls
 * back to the raw value with underscores replaced by spaces so legacy data
 * still renders something readable.
 */
export function getMuscleGroupLabel(raw: string | null | undefined): string {
  const key = resolveMuscleGroup(raw);
  if (key) return MUSCLE_GROUPS[key].displayName;
  const fallback = (raw ?? "").trim().replace(/_/g, " ");
  return fallback || "Other";
}
