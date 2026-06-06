// Server-side food database — cached barcode + text search.
//
// Why this exists: previously the client hit Open Food Facts directly (no
// cache, no fallback) and meal-plan macros came from a ~10-item static dict.
// This service is the single server entry point: it checks the `food_cache`
// table first, then falls back to an external provider (USDA FoodData Central
// for text search when USDA_FDC_API_KEY is set, Open Food Facts for barcodes
// and as the search fallback), normalizes to a canonical per-100g shape, caches
// the result, and returns it. Macros AND a curated set of micronutrients are
// normalized so the micros roll-up has data to work with.

import { storage } from "./storage";
import { MICRONUTRIENT_KEYS, type MicronutrientKey } from "@shared/micronutrients";

export interface NormalizedFood {
  source: "off" | "usda";
  externalId: string;
  name: string;
  brand: string | null;
  per100g: { calories: number | null; proteinG: number | null; carbsG: number | null; fatG: number | null };
  servingG: number | null;
  /** Micro amounts per 100g, in each micro's RDA unit (mg / mcg / g). */
  microsPer100g: Partial<Record<MicronutrientKey, number>>;
}

const TIMEOUT_MS = 6000;

async function fetchJson(url: string, headers?: Record<string, string>): Promise<any | null> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, { signal: ctrl.signal, headers });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(t);
  }
}

function num(v: unknown): number | null {
  const n = typeof v === "string" ? parseFloat(v) : (v as number);
  return Number.isFinite(n) ? n : null;
}

// ── Open Food Facts ────────────────────────────────────────────────────────
// OFF stores nutriment values per 100g; minerals/vitamins are in GRAMS.
const OFF_MICRO_MAP: { key: MicronutrientKey; offKey: string; toUnit: number }[] = [
  { key: "iron", offKey: "iron_100g", toUnit: 1000 },          // g → mg
  { key: "calcium", offKey: "calcium_100g", toUnit: 1000 },
  { key: "magnesium", offKey: "magnesium_100g", toUnit: 1000 },
  { key: "potassium", offKey: "potassium_100g", toUnit: 1000 },
  { key: "sodium", offKey: "sodium_100g", toUnit: 1000 },
  { key: "zinc", offKey: "zinc_100g", toUnit: 1000 },
  { key: "vitaminD", offKey: "vitamin-d_100g", toUnit: 1_000_000 }, // g → mcg
  { key: "vitaminB12", offKey: "vitamin-b12_100g", toUnit: 1_000_000 },
  { key: "vitaminC", offKey: "vitamin-c_100g", toUnit: 1000 },
  { key: "fiber", offKey: "fiber_100g", toUnit: 1 },           // already g
];

function normalizeOff(barcode: string, product: any): NormalizedFood | null {
  if (!product) return null;
  const n = product.nutriments || {};
  const name = product.product_name || product.generic_name;
  if (!name) return null;
  const micros: Partial<Record<MicronutrientKey, number>> = {};
  for (const m of OFF_MICRO_MAP) {
    const v = num(n[m.offKey]);
    if (v != null && v >= 0) micros[m.key] = Math.round(v * m.toUnit * 100) / 100;
  }
  return {
    source: "off",
    externalId: barcode,
    name: String(name).slice(0, 200),
    brand: product.brands ? String(product.brands).split(",")[0].trim() : null,
    per100g: {
      calories: num(n["energy-kcal_100g"]) ?? num(n["energy-kcal"]) ?? null,
      proteinG: num(n["proteins_100g"]),
      carbsG: num(n["carbohydrates_100g"]),
      fatG: num(n["fat_100g"]),
    },
    servingG: num(product.serving_quantity),
    microsPer100g: micros,
  };
}

// ── USDA FoodData Central ──────────────────────────────────────────────────
// foodNutrients carry nutrientNumber + value (per 100g) + unitName.
const USDA_NUM: Record<string, MicronutrientKey> = {
  "303": "iron", "301": "calcium", "304": "magnesium", "306": "potassium",
  "307": "sodium", "309": "zinc", "418": "vitaminB12", "401": "vitaminC", "291": "fiber",
};

function normalizeUsda(food: any): NormalizedFood | null {
  if (!food?.fdcId || !food?.description) return null;
  const macro = { calories: null as number | null, proteinG: null as number | null, carbsG: null as number | null, fatG: null as number | null };
  const micros: Partial<Record<MicronutrientKey, number>> = {};
  let vitDmcg: number | null = null;
  let vitDiu: number | null = null;
  for (const fn of (food.foodNutrients || [])) {
    const numId = String(fn.nutrientNumber ?? fn.number ?? "");
    const val = num(fn.value ?? fn.amount);
    if (val == null) continue;
    if (numId === "208") macro.calories = val;
    else if (numId === "203") macro.proteinG = val;
    else if (numId === "205") macro.carbsG = val;
    else if (numId === "204") macro.fatG = val;
    else if (numId === "328") vitDmcg = val;        // Vitamin D (D2+D3) mcg
    else if (numId === "324") vitDiu = val;          // Vitamin D IU
    else if (USDA_NUM[numId]) micros[USDA_NUM[numId]] = val;
  }
  const vitD = vitDmcg ?? (vitDiu != null ? Math.round((vitDiu / 40) * 100) / 100 : null);
  if (vitD != null) micros.vitaminD = vitD;
  return {
    source: "usda",
    externalId: String(food.fdcId),
    name: String(food.description).slice(0, 200),
    brand: food.brandOwner ? String(food.brandOwner).slice(0, 120) : null,
    per100g: macro,
    servingG: num(food.servingSize),
    microsPer100g: micros,
  };
}

function fromCacheRow(row: any): NormalizedFood {
  return {
    source: row.source,
    externalId: row.externalId,
    name: row.name,
    brand: row.brand ?? null,
    per100g: {
      calories: row.caloriesPer100g ?? null,
      proteinG: row.proteinPer100g ?? null,
      carbsG: row.carbsPer100g ?? null,
      fatG: row.fatPer100g ?? null,
    },
    servingG: row.servingG ?? null,
    microsPer100g: (row.microsPer100g ?? {}) as Partial<Record<MicronutrientKey, number>>,
  };
}

async function cache(food: NormalizedFood): Promise<void> {
  try {
    await storage.upsertFoodCache({
      source: food.source,
      externalId: food.externalId,
      name: food.name,
      brand: food.brand,
      caloriesPer100g: food.per100g.calories,
      proteinPer100g: food.per100g.proteinG,
      carbsPer100g: food.per100g.carbsG,
      fatPer100g: food.per100g.fatG,
      servingG: food.servingG,
      microsPer100g: food.microsPer100g as Record<string, number>,
    });
  } catch (err) {
    console.error("[food-db] cache write failed:", err);
  }
}

/** Barcode → food. Cache-first, then Open Food Facts. */
export async function lookupBarcode(code: string): Promise<NormalizedFood | null> {
  const clean = code.replace(/\D/g, "");
  if (!clean) return null;
  const cached = await storage.getCachedFood("off", clean);
  if (cached) return fromCacheRow(cached);
  const fields = "product_name,generic_name,brands,serving_quantity,nutriments";
  const data = await fetchJson(`https://world.openfoodfacts.org/api/v2/product/${clean}.json?fields=${fields}`);
  if (!data || data.status === 0 || !data.product) return null;
  const food = normalizeOff(clean, data.product);
  if (!food) return null;
  await cache(food);
  return food;
}

/** Text search → foods. Cache-first, then USDA FDC (if key) else Open Food Facts. */
export async function searchFoods(query: string, limit = 15): Promise<NormalizedFood[]> {
  const q = query.trim();
  if (q.length < 2) return [];
  const cachedRows = await storage.searchCachedFoods(q, limit);
  const cached = cachedRows.map(fromCacheRow);
  if (cached.length >= limit) return cached.slice(0, limit);

  const key = process.env.USDA_FDC_API_KEY;
  let fetched: NormalizedFood[] = [];
  if (key) {
    const url = `https://api.nal.usda.gov/fdc/v1/foods/search?api_key=${key}&query=${encodeURIComponent(q)}&pageSize=${limit}&dataType=Foundation,SR%20Legacy,Branded`;
    const data = await fetchJson(url);
    fetched = ((data?.foods as any[]) || []).map(normalizeUsda).filter((f): f is NormalizedFood => !!f);
  } else {
    const url = `https://world.openfoodfacts.org/cgi/search.pl?search_terms=${encodeURIComponent(q)}&search_simple=1&action=process&json=1&page_size=${limit}&fields=code,product_name,generic_name,brands,serving_quantity,nutriments`;
    const data = await fetchJson(url);
    fetched = ((data?.products as any[]) || [])
      .map((p) => normalizeOff(String(p.code || p._id || ""), p))
      .filter((f): f is NormalizedFood => !!f && !!f.externalId);
  }
  // Cache new rows (best-effort, in parallel) and merge with cache hits,
  // de-duped by source+externalId, cache rows first.
  await Promise.all(fetched.map(cache));
  const seen = new Set(cached.map((f) => `${f.source}:${f.externalId}`));
  const merged = [...cached];
  for (const f of fetched) {
    const k = `${f.source}:${f.externalId}`;
    if (!seen.has(k)) { seen.add(k); merged.push(f); }
  }
  return merged.slice(0, limit);
}

/** Scale a per-100g food to a logged gram quantity → macros + micros. */
export function scaleFood(food: NormalizedFood, grams: number): {
  calories: number; proteinG: number; carbsG: number; fatG: number;
  micros: Partial<Record<MicronutrientKey, number>>;
} {
  const f = grams / 100;
  const micros: Partial<Record<MicronutrientKey, number>> = {};
  for (const k of MICRONUTRIENT_KEYS) {
    const v = food.microsPer100g[k];
    if (v != null) micros[k] = Math.round(v * f * 100) / 100;
  }
  return {
    calories: Math.round((food.per100g.calories ?? 0) * f),
    proteinG: Math.round((food.per100g.proteinG ?? 0) * f * 10) / 10,
    carbsG: Math.round((food.per100g.carbsG ?? 0) * f * 10) / 10,
    fatG: Math.round((food.per100g.fatG ?? 0) * f * 10) / 10,
    micros,
  };
}
