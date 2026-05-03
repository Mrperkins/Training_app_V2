/**
 * server/exercisedb.ts
 *
 * Read-only adapter over the curated exercise database. Exposes lookup + search helpers used by program-builder and customize-plan.
 */

const RAPIDAPI_HOST = "exercisedb.p.rapidapi.com";
const BASE_URL = `https://${RAPIDAPI_HOST}`;

function normalize(name: string): string {
  return name
    .toLowerCase()
    .replace(/\s*\(.*?\)\s*/g, "")
    .replace(/\s*[-–,].*$/, "")
    .replace(/[^a-z0-9\s]/g, "")
    .trim();
}

function similarity(a: string, b: string): number {
  const na = normalize(a);
  const nb = normalize(b);
  if (na === nb) return 1;
  if (nb.includes(na) || na.includes(nb)) return 0.9;
  const wordsA = new Set(na.split(/\s+/));
  const wordsB = new Set(nb.split(/\s+/));
  let overlap = 0;
  for (const w of wordsA) {
    if (wordsB.has(w)) overlap++;
  }
  return overlap / Math.max(wordsA.size, wordsB.size);
}
export async function fetchExerciseGif(name: string): Promise<string | null> {
  const key = process.env.RAPIDAPI_KEY;
  if (!key) {
    console.warn("[exercisedb] RAPIDAPI_KEY not set — skipping GIF fetch");
    return null;
  }

  try {
    const encoded = encodeURIComponent(normalize(name));
    const url = `${BASE_URL}/exercises/name/${encoded}?limit=3&offset=0`;

    const res = await fetch(url, {
      headers: {
        "X-RapidAPI-Key": key,
        "X-RapidAPI-Host": RAPIDAPI_HOST,
      },
    });

    if (!res.ok) {
      console.warn(`[exercisedb] API error ${res.status} for "${name}"`);
      return null;
    }

    const data = await res.json() as Array<{ name: string; gifUrl?: string }>;
    if (!Array.isArray(data) || data.length === 0) return null;

    const best = data.reduce<{ item: typeof data[0]; score: number } | null>((acc, item) => {
      const score = similarity(name, item.name ?? "");
      if (!acc || score > acc.score) return { item, score };
      return acc;
    }, null);

    if (!best || best.score < 0.3 || !best.item.gifUrl) return null;

    return best.item.gifUrl;
  } catch (err) {
    console.warn("[exercisedb] Fetch error for", name, err instanceof Error ? err.message : err);
    return null;
  }
}
