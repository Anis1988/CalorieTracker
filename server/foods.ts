import { createHash } from 'node:crypto';
import type { FoodRef, Per100 } from '../src/lib/types.js';
import { getCache, putCache } from './store.js';

/**
 * 📚 Food databases, to check the AI's numbers (optional, each only when its key is set; none = skipped):
 *   USDA FoodData Central  USDA_FDC_API_KEY (free, api.data.gov; DEMO_KEY works for a quick test)
 *   Nutritionix            NUTRITIONIX_APP_ID + NUTRITIONIX_APP_KEY
 *   Edamam                 EDAMAM_APP_ID + EDAMAM_APP_KEY (Nutrition Analysis API)
 * Asked in that order; the first one that knows the food wins. Answers are per 100 g, kept 30 days
 * (ct:cache:food:…; "not found" 1 day), so the same food is asked once.
 */
const env = (k: string) => process.env[k]?.trim() ?? '';
export function foodDbs(): FoodRef['source'][] {
  const out: FoodRef['source'][] = [];
  if (env('USDA_FDC_API_KEY')) out.push('USDA');
  if (env('NUTRITIONIX_APP_ID') && env('NUTRITIONIX_APP_KEY')) out.push('Nutritionix');
  if (env('EDAMAM_APP_ID') && env('EDAMAM_APP_KEY')) out.push('Edamam');
  return out;
}

const r1 = (n: unknown) => { const x = Number(n); return Number.isFinite(x) && x > 0 ? Math.round(x * 10) / 10 : 0; };
const per100Of = (p: Partial<Per100>): Per100 => {
  const protein = r1(p.protein), carbs = r1(p.carbs), fat = r1(p.fat);
  return { calories: Math.round(r1(p.calories) || protein * 4 + carbs * 4 + fat * 9), protein, carbs, fat, fiber: r1(p.fiber), sugar: r1(p.sugar) };
};
const get = async (url: string, init: RequestInit = {}) => {
  const res = await fetch(url, { ...init, signal: AbortSignal.timeout(7000) });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json() as Promise<Record<string, unknown>>;
};

// ---------- USDA FoodData Central ----------
const STOP = new Set(['a', 'an', 'and', 'the', 'of', 'with', 'in', 'on', 'or', 'for', 'some', 'small', 'medium', 'large', 'piece', 'pieces', 'slice', 'slices', 'cup', 'bowl', 'side', 'homemade']);
const words = (s: string) => s.toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').split(/\s+/).filter((w) => w.length > 1 && !STOP.has(w)).map((w) => w.replace(/(?<=[a-z]{3})(es|s)$/, ''));
type UsdaFood = { fdcId: number; description: string; dataType?: string; gtinUpc?: string; brandOwner?: string; brandName?: string; servingSize?: number; servingSizeUnit?: string; foodNutrients?: { nutrientId?: number; unitName?: string; value?: number }[] };
function usdaPer100(f: UsdaFood): Per100 {
  const v = (...ids: number[]) => { for (const id of ids) { const n = f.foodNutrients?.find((x) => x.nutrientId === id); if (n && Number(n.value) > 0) return Number(n.value); } return 0; };
  const kj = v(1062);
  // 1008 = Energy (kcal); Foundation foods often only have the Atwater ones (2048 / 2047).
  return per100Of({ calories: v(1008, 2048, 2047) || kj / 4.184, protein: v(1003), carbs: v(1005), fat: v(1004), fiber: v(1079), sugar: v(2000, 1063) });
}
const usdaLink = (id: number) => `https://fdc.nal.usda.gov/food-details/${id}/nutrients`;
const usdaSearch = async (query: string, types: string, size = 8) => {
  const q = new URLSearchParams({ api_key: env('USDA_FDC_API_KEY'), query, dataType: types, pageSize: String(size) });
  return ((await get(`https://api.nal.usda.gov/fdc/v1/foods/search?${q}`))?.foods ?? []) as UsdaFood[];
};
/** Best plain-words match: most of the name's words in the description, fewest extra words; dry/powder forms only when asked. */
// Words in a USDA name that add calories when the name you gave doesn't say them ("with sauce", "fried").
const ADDS = new Set(['sauce', 'gravy', 'breaded', 'battered', 'fried', 'cheese', 'cream', 'creamed', 'butter', 'sugar', 'syrup', 'honey', 'coated', 'glazed', 'stuffed', 'dressing', 'sweetened', 'eaten', 'oil', 'margarine', 'fat']);
function bestMatch(name: string, foods: UsdaFood[]): UsdaFood | null {
  const q = words(name);
  if (!q.length) return null;
  let best: { f: UsdaFood; score: number } | null = null;
  for (const f of foods) {
    // "without sauce", "no added fat", "skin not eaten" describe what ISN'T there.
    const desc = f.description.replace(/\b(without|no added|no|not)\s+[a-z]+/gi, ' ');
    const d = words(desc);
    const hit = q.filter((w) => d.includes(w)).length / q.length;
    if (hit < 0.6) continue;
    const odd = /\b(dry|uncooked|dehydrated|powder|unprepared|baby food|infant)\b/i.test(desc) && !/\b(dry|powder|raw|uncooked|baby)\b/i.test(name) ? 0.3 : 0;
    // USDA names start with the food itself ("Rice, white, cooked"): a different main food ("Beans and white rice") is a poor match.
    const head = words(desc.split(',')[0]).some((w) => !q.includes(w)) ? 0.35 : 0;
    const extra = d.filter((w) => !q.includes(w)).reduce((t, w) => t + (ADDS.has(w) ? 0.12 : 0.02), 0);
    const score = hit - odd - head - extra;
    if (!best || score > best.score) best = { f, score };
  }
  return best && best.score >= 0.45 ? best.f : null;
}
async function usda(name: string): Promise<FoodRef | null> {
  // Survey (FNDDS) = foods as people eat them (cooked rice, grilled chicken); then the reference tables.
  let f = bestMatch(name, await usdaSearch(name, 'Survey (FNDDS)'));
  f ??= bestMatch(name, await usdaSearch(name, 'Foundation,SR Legacy'));
  return f ? { source: 'USDA', match: f.description.slice(0, 90), per100: usdaPer100(f), link: usdaLink(f.fdcId) } : null;
}

/** A barcode USDA knows from its branded foods (when Open Food Facts doesn't). */
export async function usdaBarcode(code: string): Promise<{ name: string; per100: Per100; serving?: number; link: string } | null> {
  if (!env('USDA_FDC_API_KEY')) return null;
  const n = code.replace(/\D/g, '');
  const key = `food:upc:${n}`;
  const hit = await getCache<{ none?: true; name: string; per100: Per100; serving?: number; link: string }>(key);
  if (hit) return hit.none ? null : hit;
  const strip = (s?: string) => (s ?? '').replace(/\D/g, '').replace(/^0+/, '');
  const f = (await usdaSearch(n, 'Branded', 10)).find((x) => strip(x.gtinUpc) === strip(n));
  if (!f) { await putCache(key, { none: true }, 1); return null; }
  const brand = (f.brandName || f.brandOwner || '').trim();
  const title = f.description.toLowerCase().replace(/(^|\s)\S/g, (c) => c.toUpperCase());
  const out = { name: [brand && !title.toLowerCase().includes(brand.toLowerCase()) ? brand : '', title].filter(Boolean).join(' ').slice(0, 90), per100: usdaPer100(f), serving: /^(g|grm|ml|mlt)$/i.test(f.servingSizeUnit ?? '') && Number(f.servingSize) > 0 ? Math.round(Number(f.servingSize)) : undefined, link: usdaLink(f.fdcId) };
  await putCache(key, out, 30);
  return out;
}

// ---------- Nutritionix (natural language: "100 g grilled chicken") ----------
async function nutritionix(name: string): Promise<FoodRef | null> {
  const j = await get('https://trackapi.nutritionix.com/v2/natural/nutrients', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-app-id': env('NUTRITIONIX_APP_ID'), 'x-app-key': env('NUTRITIONIX_APP_KEY') },
    body: JSON.stringify({ query: `100 g ${name}` }),
  });
  const f = (j?.foods as Record<string, number & string>[] | undefined)?.[0];
  const g = Number(f?.serving_weight_grams);
  if (!f || !(g > 0)) return null;
  const k = 100 / g;
  return { source: 'Nutritionix', match: String(f.food_name).slice(0, 90), per100: per100Of({ calories: f.nf_calories * k, protein: f.nf_protein * k, carbs: f.nf_total_carbohydrate * k, fat: f.nf_total_fat * k, fiber: f.nf_dietary_fiber * k, sugar: f.nf_sugars * k }) };
}

// ---------- Edamam Nutrition Analysis ("100 g white rice") ----------
async function edamam(name: string): Promise<FoodRef | null> {
  const q = new URLSearchParams({ app_id: env('EDAMAM_APP_ID'), app_key: env('EDAMAM_APP_KEY'), 'nutrition-type': 'logging', ingr: `100 g ${name}` });
  const j = await get(`https://api.edamam.com/api/nutrition-data?${q}`) as { totalWeight?: number; totalNutrients?: Record<string, { quantity?: number }>; ingredients?: { parsed?: { food?: string; weight?: number; nutrients?: Record<string, { quantity?: number }> }[] }[] } | null;
  const p = j?.ingredients?.[0]?.parsed?.[0];
  const nu = j?.totalNutrients && Object.keys(j.totalNutrients).length ? j.totalNutrients : p?.nutrients;
  const g = Number(j?.totalWeight || p?.weight);
  if (!nu || !(g > 0)) return null;
  const v = (k: string) => (Number(nu[k]?.quantity) || 0) * (100 / g);
  return { source: 'Edamam', match: String(p?.food ?? name).slice(0, 90), per100: per100Of({ calories: v('ENERC_KCAL'), protein: v('PROCNT'), carbs: v('CHOCDF'), fat: v('FAT'), fiber: v('FIBTG'), sugar: v('SUGAR') }) };
}

const ASK = { USDA: usda, Nutritionix: nutritionix, Edamam: edamam } as const;

/** Each name → what the first database that knows it says (per 100 g), or null. Never throws. */
export async function lookUpFoods(names: string[]): Promise<Record<string, FoodRef | null>> {
  const dbs = foodDbs();
  const out: Record<string, FoodRef | null> = {};
  const list = [...new Set(names.map((n) => String(n).trim().slice(0, 80)).filter(Boolean))].slice(0, 12);
  await Promise.all(list.map(async (name) => {
    out[name] = null;
    for (const db of dbs) {
      const key = `food:${db}:${createHash('sha256').update(name.toLowerCase()).digest('hex').slice(0, 32)}`;
      try {
        const hit = await getCache<FoodRef | { none: true }>(key);
        if (hit) { if ('none' in hit) continue; out[name] = hit; break; }
        const ref = await ASK[db](name);
        await putCache(key, ref ?? { none: true }, ref ? 30 : 1);
        if (ref) { out[name] = ref; break; }
      } catch { /* that database is busy or the key is wrong: try the next one, the AI's numbers stay */ }
    }
  }));
  return out;
}
