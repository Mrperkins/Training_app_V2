// Task #278 — Wedding Prep date-anchored peaking mesocycle.
//
// Pure helper. Given the athlete's wedding/event date and "today", reverse-
// engineer which mesocycle block they are in, plus the volume/intensity
// modulators that block implies and a one-line "what changes next week"
// blurb the dashboard renders under the countdown card.
//
// Block calendar (counted backwards from the event):
//   • daysToEvent ≥ 15  → cycle of Accumulation / Intensification driven by
//                          the standard 4-week meso phase. No volume cut.
//   • 8 ≤ daysToEvent ≤ 14 → Realization / Peak (week 1): volume cut to
//                              ~60% of normal, intensity held at 100%, no
//                              new accessory volume.
//   • 0 ≤ daysToEvent ≤ 7 → Realization / Peak (week 2 — event week):
//                              volume cut to ~50% of normal, intensity held
//                              at 100%, accessory work pruned entirely.
//   • -14 ≤ daysToEvent ≤ -1 → post-event Transition / Recovery: volume
//                              ~60% of normal, intensity dropped to 85% so
//                              the athlete decompresses cleanly instead of
//                              being stranded on a peak.
//   • daysToEvent ≤ -15 → fade-out Transition: volume ~70%, intensity 85%,
//                          but the timeline also flags `needsReonboard=true`
//                          so the UI nudges the athlete to re-onboard onto
//                          a new pathway.
//
// All multipliers are floats in [0,1]. Callers apply them to set count
// (volumeMultiplier) and prescribed weight (intensityMultiplier).

export type WeddingBlock =
  | "Accumulation"
  | "Intensification"
  | "Realization"
  | "Transition";

export interface WeddingPrepBlockResult {
  /** Block label surfaced to the athlete UI. */
  block: WeddingBlock;
  /** Whole days from `today` to the event (positive = future, negative = past). */
  daysToEvent: number;
  /** Whole weeks (rounded toward 0) from today to the event. */
  weeksToEvent: number;
  /** True during the final 14-day Realization window. */
  isPeakWeek: boolean;
  /** True once the event date has passed (daysToEvent < 0). */
  isPostEvent: boolean;
  /** True when the athlete is in the fade-out window (>2 weeks post-event). */
  needsReonboard: boolean;
  /** Multiply the program's prescribed sets by this. */
  volumeMultiplier: number;
  /** Multiply prescribed working weight by this. 1.0 in peak (intensity held). */
  intensityMultiplier: number;
  /** Drop accessory work entirely when true (final event week). */
  pruneAccessories: boolean;
  /** Short, athlete-facing summary of the active block. */
  blockSummary: string;
  /** Athlete-facing one-liner: what changes when the next block flips. */
  nextWeekChange: string;
}

export interface WeddingPrepInputs {
  /** Event date in YYYY-MM-DD (treated as a calendar day, not a wall-clock). */
  eventDateISO: string;
  /** Defaults to "now". Provide a Date when computing for a future check. */
  today?: Date;
}

/** Number of whole calendar days from `from` to `to` (UTC midnight basis). */
function diffDaysUTC(from: Date, to: Date): number {
  const a = Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), from.getUTCDate());
  const b = Date.UTC(to.getUTCFullYear(), to.getUTCMonth(), to.getUTCDate());
  return Math.round((b - a) / 86_400_000);
}

/**
 * Parse a YYYY-MM-DD into a UTC-midnight Date. Returns null on bad input.
 *
 * Strict calendar validation: round-trips the parsed components back through
 * the resulting Date so impossible dates like "2026-02-31" or "2026-13-01"
 * are rejected instead of being silently rolled forward by the JS Date
 * constructor (which would otherwise turn 2026-02-31 into 2026-03-03 and
 * shift the entire peaking calendar).
 */
export function parseEventDate(iso: string | null | undefined): Date | null {
  if (!iso) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  if (!y || !mo || !d) return null;
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (Number.isNaN(dt.getTime())) return null;
  // Reject overflow: if the JS Date rolled the components forward
  // (e.g. Feb 31 → Mar 3) the round-tripped UTC parts won't match.
  if (
    dt.getUTCFullYear() !== y
    || dt.getUTCMonth() !== mo - 1
    || dt.getUTCDate() !== d
  ) return null;
  return dt;
}

export function computeWeddingPrepBlock(
  inputs: WeddingPrepInputs,
): WeddingPrepBlockResult | null {
  const eventDate = parseEventDate(inputs.eventDateISO);
  if (!eventDate) return null;
  const today = inputs.today ?? new Date();
  const daysToEvent = diffDaysUTC(today, eventDate);
  const weeksToEvent = daysToEvent >= 0
    ? Math.floor(daysToEvent / 7)
    : -Math.floor(-daysToEvent / 7);

  // ── Final week (event week): hard volume cut, no accessory work ──
  if (daysToEvent >= 0 && daysToEvent <= 7) {
    return {
      block: "Realization",
      daysToEvent,
      weeksToEvent,
      isPeakWeek: true,
      isPostEvent: false,
      needsReonboard: false,
      volumeMultiplier: 0.5,
      intensityMultiplier: 1.0,
      pruneAccessories: true,
      blockSummary:
        "Peak week — top sets only. Working weight held; accessory volume removed so you arrive feeling fresh.",
      nextWeekChange:
        "After your event we'll drop into a short recovery block to decompress.",
    };
  }

  // ── Penultimate week: Realization week 1, accessories trimmed ──
  if (daysToEvent >= 8 && daysToEvent <= 14) {
    return {
      block: "Realization",
      daysToEvent,
      weeksToEvent,
      isPeakWeek: true,
      isPostEvent: false,
      needsReonboard: false,
      volumeMultiplier: 0.6,
      intensityMultiplier: 1.0,
      pruneAccessories: false,
      blockSummary:
        "Realization / peaking — sets cut ~40% while loads stay heavy. Accessory volume trimmed.",
      nextWeekChange:
        "Next week is event week: volume drops further and accessory work is removed entirely.",
    };
  }

  // ── Future, but outside the peak window: cycle Acc → Int by meso phase ──
  if (daysToEvent >= 15) {
    // 4-week meso pattern; weeks 1+2 Accumulation, weeks 3+ Intensification,
    // walked backwards from the event so the last full week before peaking
    // is always Intensification (matches the flow Acc → Int → Realization).
    const fullWeeksOut = Math.floor((daysToEvent - 14) / 7); // 0 = the week just before peak
    const phase = fullWeeksOut % 4;
    const block: WeddingBlock = phase < 2 ? "Intensification" : "Accumulation";
    const isInt = block === "Intensification";
    return {
      block,
      daysToEvent,
      weeksToEvent,
      isPeakWeek: false,
      isPostEvent: false,
      needsReonboard: false,
      volumeMultiplier: 1.0,
      intensityMultiplier: 1.0,
      pruneAccessories: false,
      blockSummary: isInt
        ? "Intensification — moderate volume at higher %1RM. Building peak strength."
        : "Accumulation — high volume at moderate intensity. Building work capacity.",
      nextWeekChange: daysToEvent <= 21
        ? "Next week begins your 2-week peak: volume cuts ~40% and accessory work is trimmed."
        : (isInt
            ? "Next block returns to Accumulation — more sets at slightly lower load."
            : "Next block shifts to Intensification — fewer sets at heavier load."),
    };
  }

  // ── Post-event recovery (≤ 14 days after) ──
  if (daysToEvent >= -14) {
    return {
      block: "Transition",
      daysToEvent,
      weeksToEvent,
      isPeakWeek: false,
      isPostEvent: true,
      needsReonboard: false,
      volumeMultiplier: 0.6,
      intensityMultiplier: 0.85,
      pruneAccessories: false,
      blockSummary:
        "Post-event recovery — light, regression-friendly volume to decompress without losing your base.",
      nextWeekChange:
        "Next week we'll prompt you to re-onboard onto a new pathway. Until then: maintenance only.",
    };
  }

  // ── Fade-out: > 14 days post-event, prompt re-onboard ──
  return {
    block: "Transition",
    daysToEvent,
    weeksToEvent,
    isPeakWeek: false,
    isPostEvent: true,
    needsReonboard: true,
    volumeMultiplier: 0.7,
    intensityMultiplier: 0.85,
    pruneAccessories: false,
    blockSummary:
      "Maintenance — your event has passed. Pick a new pathway to resume progression.",
    nextWeekChange:
      "Re-onboard onto a new pathway to swap maintenance for a fresh progression block.",
  };
}
