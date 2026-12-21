/**
 * The coach's AI client report, validated before it is stored or shown.
 *
 * The report is model output: `POST /api/coach/clients/:id/ai-report` asks
 * for JSON of a fixed shape and stored whatever parsed. A reply with
 * `recommendations` as one string, or a volume-trend row with no muscle
 * group, crashed the coach's client page (`.map` of a string,
 * `.replace` of undefined), and the share link with it. Constitution rule 5:
 * model output is validated before use.
 *
 * `normalizeAiReport` keeps every usable part and drops or coerces the rest:
 *  - strings are trimmed and capped; a non-string becomes "" (or is dropped
 *    from a list);
 *  - a list given as one string becomes a one-item list;
 *  - a volume trend needs a muscle group; its trend is one of
 *    increasing | maintaining | declining (anything else reads maintaining);
 *  - `dataWindow` is the server's window, not the model's.
 * Reports already stored are normalized again when they are read.
 */

export type AiReportTrend = "increasing" | "maintaining" | "declining";

export type AiReportJson = {
  progressSummary: string;
  volumeTrends: Array<{ muscleGroup: string; trend: AiReportTrend; detail: string }>;
  recoveryStatus: string;
  potentialPlateaus: string[];
  injuryRiskFlags: string[];
  recommendations: string[];
  dataWindow: string;
};

const MAX_TEXT = 1200;
const MAX_ITEM = 400;
const MAX_ITEMS = 12;

function text(v: unknown, max = MAX_TEXT): string {
  if (typeof v === "number" && Number.isFinite(v)) return String(v);
  if (typeof v !== "string") return "";
  const t = v.trim();
  return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t;
}

function list(v: unknown): string[] {
  const items = Array.isArray(v) ? v : typeof v === "string" ? [v] : [];
  return items.map(i => text(i, MAX_ITEM)).filter(Boolean).slice(0, MAX_ITEMS);
}

function trendOf(v: unknown): AiReportTrend {
  const t = typeof v === "string" ? v.trim().toLowerCase() : "";
  if (t === "increasing" || t === "declining" || t === "maintaining") return t;
  return "maintaining";
}

/**
 * A stored or freshly generated report in the shape the coach screens read.
 * `raw` is the parsed model JSON (or anything else); `dataWindow` the
 * server's window when known, else the stored one.
 */
export function normalizeAiReport(raw: unknown, dataWindow?: string): AiReportJson {
  const r = raw && typeof raw === "object" && !Array.isArray(raw) ? raw as Record<string, unknown> : {};
  const trends = Array.isArray(r.volumeTrends) ? r.volumeTrends : [];
  return {
    progressSummary: text(r.progressSummary),
    volumeTrends: trends
      .filter((t): t is Record<string, unknown> => !!t && typeof t === "object" && !Array.isArray(t))
      .map(t => ({ muscleGroup: text(t.muscleGroup, 60), trend: trendOf(t.trend), detail: text(t.detail, MAX_ITEM) }))
      .filter(t => t.muscleGroup !== "")
      .slice(0, MAX_ITEMS),
    recoveryStatus: text(r.recoveryStatus),
    potentialPlateaus: list(r.potentialPlateaus),
    injuryRiskFlags: list(r.injuryRiskFlags),
    recommendations: list(r.recommendations),
    dataWindow: dataWindow ?? text(r.dataWindow, 80),
  };
}

/**
 * Parses the model's reply. Not JSON (or not an object) → the text becomes
 * the summary, as before, so the coach still sees what came back.
 */
export function parseAiReport(rawText: string, dataWindow: string): AiReportJson {
  try {
    const parsed: unknown = JSON.parse(rawText);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) return normalizeAiReport(parsed, dataWindow);
  } catch { /* fall through */ }
  return normalizeAiReport({ progressSummary: rawText }, dataWindow);
}

/** Whether a report says anything at all (an empty one is not stored). */
export function aiReportHasContent(r: AiReportJson): boolean {
  return !!(r.progressSummary || r.recoveryStatus || r.volumeTrends.length || r.potentialPlateaus.length
    || r.injuryRiskFlags.length || r.recommendations.length);
}
