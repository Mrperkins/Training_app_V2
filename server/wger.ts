// Generic typed wrapper around the wger.de v2 REST API.
//
// Phase 1 (Task #437) only consumes /exerciseinfo/, but this module is
// intentionally factored as a thin reusable client (request helper +
// shared auth / timeout / retry) so future phases can plug in:
//   • Phase 2 — POST /workoutlog/   (per-set logging)
//   • Phase 3 — GET  /ingredient/ + /nutritionplan/  (nutrition)
//   • Phase 4 — POST /routine/ + GET /routine/{id}/date-sequence-gym
//
// Always prefers /exerciseinfo/ over /exercise/: it returns category,
// muscles (primary + secondary), equipment, images, videos, and English
// + other-language translations in a single round-trip.

const BASE = "https://wger.de/api/v2";
const ENGLISH_LANGUAGE_ID = 2;
const REQUEST_TIMEOUT_MS = 10_000;

// ─────────────────────────── Types ────────────────────────────────────

export type WgerTranslation = {
  id: number;
  name: string;
  description: string; // HTML
  language: number;
};

export type WgerImage = {
  id: number;
  image: string;        // absolute URL
  is_main: boolean;
};

export type WgerVideo = {
  id: number;
  video: string;        // absolute URL
  is_main: boolean;
};

export type WgerMuscle = {
  id: number;
  name: string;
  name_en?: string;
  is_front?: boolean;
};

export type WgerEquipment = {
  id: number;
  name: string;
};

export type WgerCategory = {
  id: number;
  name: string;
};

export type ExerciseInfo = {
  id: number;
  uuid: string;
  category: WgerCategory | null;
  muscles: WgerMuscle[];
  muscles_secondary: WgerMuscle[];
  equipment: WgerEquipment[];
  images: WgerImage[];
  videos: WgerVideo[];
  translations: WgerTranslation[];
};

// Distilled, English-only projection used by callers. Created via
// `pickEnglish()` so we never leak HTML or non-en text into the DB.
export type ExerciseInfoEn = {
  wgerId: number;
  name: string;
  description: string;     // plain text
  imageUrl: string | null;
  videoUrl: string | null;
  category: string | null;
  primaryMuscles: string[];
  secondaryMuscles: string[];
  equipment: string[];
};

// ─────────────────────────── HTTP core ────────────────────────────────

function authHeaders(): Record<string, string> {
  const key = process.env.WGER_API_KEY;
  return key ? { Authorization: `Token ${key}` } : {};
}

// Shared HTTP core with timeout, auth, and a small retry policy for
// transient network errors and 5xx responses. 4xx responses are not
// retried — they indicate a permanent problem with the request itself.
const MAX_RETRIES = 2;
const RETRY_BASE_MS = 300;

async function wgerFetch<T>(path: string, init?: RequestInit): Promise<T | null> {
  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    const ctrl = new AbortController();
    const timeout = setTimeout(() => ctrl.abort(), REQUEST_TIMEOUT_MS);
    try {
      const res = await fetch(`${BASE}${path}`, {
        ...init,
        signal: ctrl.signal,
        headers: {
          Accept: "application/json",
          ...authHeaders(),
          ...(init?.headers ?? {}),
        },
      });
      if (res.ok) return (await res.json()) as T;
      // 5xx → transient, retry with backoff. 4xx → permanent, give up.
      if (res.status >= 500 && attempt < MAX_RETRIES) {
        await new Promise((r) => setTimeout(r, RETRY_BASE_MS * Math.pow(2, attempt)));
        continue;
      }
      console.warn(`[wger] ${res.status} ${path}`);
      return null;
    } catch (err) {
      // Network / timeout / abort — retry with backoff.
      if (attempt < MAX_RETRIES) {
        await new Promise((r) => setTimeout(r, RETRY_BASE_MS * Math.pow(2, attempt)));
        continue;
      }
      console.warn("[wger] fetch error", path, err instanceof Error ? err.message : err);
      return null;
    } finally {
      clearTimeout(timeout);
    }
  }
  return null;
}

type Page<T> = { count: number; next: string | null; results: T[] };

// ─────────────────────────── Catalog cache ────────────────────────────
//
// wger has ~900 English exercises. Pulling the full catalog once and
// matching in-process is cheaper and more reliable than hitting the
// /search/ endpoint (which has its own quirks around language filtering
// and returns a different shape). The cache lives for the process
// lifetime; backfills + on-demand cache misses share it.

let catalogCache: ExerciseInfo[] | null = null;
let catalogLoading: Promise<ExerciseInfo[]> | null = null;

async function loadCatalog(): Promise<ExerciseInfo[]> {
  if (catalogCache) return catalogCache;
  if (catalogLoading) return catalogLoading;
  catalogLoading = (async () => {
    const out: ExerciseInfo[] = [];
    let url: string | null = `/exerciseinfo/?language=${ENGLISH_LANGUAGE_ID}&limit=200`;
    while (url) {
      // Use the path part only — wger's `next` is an absolute URL.
      const path: string = url.startsWith("http") ? url.replace(BASE, "") : url;
      const page: Page<ExerciseInfo> | null = await wgerFetch<Page<ExerciseInfo>>(path);
      if (!page) break;
      out.push(...page.results);
      url = page.next;
    }
    catalogCache = out;
    return out;
  })();
  try {
    return await catalogLoading;
  } finally {
    catalogLoading = null;
  }
}

// ─────────────────────────── Projection ───────────────────────────────

function stripHtml(html: string): string {
  return html
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

export function pickEnglish(info: ExerciseInfo): ExerciseInfoEn | null {
  // English-only by design — return null when wger has no English
  // translation so non-English text never leaks into the local catalog.
  const t = info.translations.find((x) => x.language === ENGLISH_LANGUAGE_ID);
  if (!t || !t.name) return null;
  const mainImg =
    info.images.find((i) => i.is_main)?.image ?? info.images[0]?.image ?? null;
  const mainVid =
    info.videos.find((v) => v.is_main)?.video ?? info.videos[0]?.video ?? null;
  return {
    wgerId: info.id,
    name: t.name.trim(),
    description: stripHtml(t.description ?? ""),
    imageUrl: mainImg,
    videoUrl: mainVid,
    category: info.category?.name ?? null,
    primaryMuscles: info.muscles.map((m) => (m.name_en || m.name).toLowerCase()),
    secondaryMuscles: info.muscles_secondary.map((m) =>
      (m.name_en || m.name).toLowerCase(),
    ),
    equipment: info.equipment.map((e) => e.name.toLowerCase()),
  };
}

// ─────────────────────────── Public API ───────────────────────────────

export async function getExerciseInfo(wgerId: number): Promise<ExerciseInfoEn | null> {
  const info = await wgerFetch<ExerciseInfo>(`/exerciseinfo/${wgerId}/`);
  if (!info) return null;
  return pickEnglish(info);
}

export type SearchHints = {
  equipment?: string;       // free-text from our `exercises.equipment` column
  muscleGroup?: string;     // free-text from our `exercises.muscle_group` column
};

export type Match = {
  candidate: ExerciseInfoEn;
  score: number;            // 0..1 composite
  nameScore: number;
  equipmentMatch: boolean;
  muscleMatch: boolean;
};

function normalize(s: string): string {
  return s
    .toLowerCase()
    .replace(/\(.*?\)/g, " ")
    .replace(/[,\-–_/]/g, " ")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const NAME_STOPWORDS = new Set([
  "the", "a", "an", "with", "and", "or", "to", "for", "of",
]);

function tokens(s: string): Set<string> {
  return new Set(
    normalize(s)
      .split(/\s+/)
      .filter((w) => w && !NAME_STOPWORDS.has(w)),
  );
}

function nameSimilarity(a: string, b: string): number {
  const na = normalize(a);
  const nb = normalize(b);
  if (!na || !nb) return 0;
  if (na === nb) return 1;
  const ta = tokens(a);
  const tb = tokens(b);
  if (ta.size === 0 || tb.size === 0) return 0;
  let overlap = 0;
  for (const w of ta) if (tb.has(w)) overlap++;
  // Jaccard with a small bonus when one fully contains the other.
  const jaccard = overlap / (ta.size + tb.size - overlap);
  const containment =
    nb.includes(na) || na.includes(nb)
      ? 0.15
      : 0;
  return Math.min(1, jaccard + containment);
}

// Loose containment match across any equipment / muscle name returned by
// wger, allowing for tokenization differences ("dumbbells" → "dumbbell").
function looseIncludes(haystack: string[], needle: string): boolean {
  const n = normalize(needle).replace(/s$/, "");
  if (!n) return false;
  return haystack.some((h) => {
    const hn = normalize(h).replace(/s$/, "");
    return hn === n || hn.includes(n) || n.includes(hn);
  });
}

const MUSCLE_GROUP_ALIASES: Record<string, string[]> = {
  chest: ["chest", "pectoralis", "pectorals"],
  back: ["back", "latissimus", "trapezius", "rhomboid", "erector"],
  shoulders: ["shoulders", "deltoid", "anterior deltoid"],
  biceps: ["biceps", "biceps brachii"],
  triceps: ["triceps", "triceps brachii"],
  legs: ["quadriceps", "hamstrings", "gluteus", "calves", "gastrocnemius", "soleus"],
  quads: ["quadriceps"],
  hamstrings: ["hamstrings", "biceps femoris"],
  glutes: ["gluteus", "glutes"],
  calves: ["calves", "gastrocnemius", "soleus"],
  core: ["abs", "rectus", "obliquus"],
  abs: ["abs", "rectus abdominis"],
  forearms: ["forearms", "brachioradialis"],
};

function muscleMatches(group: string | undefined, candidate: ExerciseInfoEn): boolean {
  if (!group) return false;
  const aliases = MUSCLE_GROUP_ALIASES[group.toLowerCase()] ?? [group.toLowerCase()];
  const all = [...candidate.primaryMuscles, ...candidate.secondaryMuscles, candidate.category ?? ""].map((s) => s.toLowerCase());
  return aliases.some((a) => all.some((m) => m.includes(a)));
}

export async function searchExerciseInfo(
  name: string,
  hints: SearchHints = {},
): Promise<Match[]> {
  const catalog = await loadCatalog();
  const scored: Match[] = [];
  for (const info of catalog) {
    const cand = pickEnglish(info);
    if (!cand) continue;
    const nameScore = nameSimilarity(name, cand.name);
    if (nameScore < 0.2) continue;
    const equipmentMatch = hints.equipment ? looseIncludes(cand.equipment, hints.equipment) : false;
    const muscleMatch = muscleMatches(hints.muscleGroup, cand);
    // Composite: name dominates, hints break ties.
    const score =
      nameScore * 0.8 +
      (equipmentMatch ? 0.1 : 0) +
      (muscleMatch ? 0.1 : 0);
    scored.push({ candidate: cand, score, nameScore, equipmentMatch, muscleMatch });
  }
  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, 5);
}

// Default acceptance threshold. Calibrated against the seed catalog via
// scripts/wger-match-report.ts — name-only Jaccard ≥ 0.5 corresponds to
// composite ≥ 0.40 once equipment/muscle bonuses are folded in. Override
// per-call if a script needs a stricter / looser cutoff.
export const DEFAULT_MATCH_THRESHOLD = 0.5;

export function bestMatch(
  matches: Match[],
  threshold = DEFAULT_MATCH_THRESHOLD,
): Match | null {
  const top = matches[0];
  if (!top || top.score < threshold) return null;
  return top;
}

export async function listAllExerciseInfo(): Promise<ExerciseInfoEn[]> {
  const catalog = await loadCatalog();
  return catalog.map(pickEnglish).filter((x): x is ExerciseInfoEn => x !== null);
}

export function clearCatalogCache(): void {
  catalogCache = null;
}
