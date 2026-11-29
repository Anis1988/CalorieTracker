import { guard, json, rateLimited } from '../server/guard.js';
import { analyze } from '../server/ai.js';
import { lookUpFoods, usdaBarcode } from '../server/foods.js';
import { getSettings } from '../server/store.js';
import type { Provider } from '../src/lib/types.js';

/**
 * POST { image?: dataURL, text?, note?, model? } → the breakdown (nothing is saved here).
 * POST { lookup: [food names] } → { foods: {name: FoodRef | null} } from the food databases (📚, no AI, `server/foods.ts`).
 * POST { barcode } → { product } from USDA's branded foods (when Open Food Facts didn't know it).
 */
export async function POST(req: Request): Promise<Response> {
  const blocked = guard(req, 'foods', 60);
  if (blocked) return blocked;
  const b = (await req.json().catch(() => ({}))) as { image?: string; text?: string; note?: string; model?: Provider; lookup?: unknown; barcode?: unknown };
  if (Array.isArray(b.lookup)) return json({ foods: await lookUpFoods(b.lookup.filter((x): x is string => typeof x === 'string')) });
  if (typeof b.barcode === 'string') {
    try { return json({ product: /^\d{6,14}$/.test(b.barcode) ? await usdaBarcode(b.barcode) : null }); } catch (e) { return json({ error: `USDA: ${e instanceof Error ? e.message : String(e)}` }, 502); }
  }
  const slow = rateLimited(req, 'analyze', 20); // the AI reads: as before
  if (slow) return slow;
  const m = b.image?.match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/);
  if (b.image && !m) return json({ error: 'That picture couldn’t be read. Try another one.' }, 400);
  const text = b.text?.trim().slice(0, 1000);
  if (!m && !text) return json({ error: 'Send a photo or a few words about what you ate.' }, 400);
  try {
    const s = await getSettings();
    const out = await analyze({ image: m ? { mime: m[1], data: m[2] } : undefined, text, note: b.note?.trim().slice(0, 300), model: b.model === 'claude' || b.model === 'gemini' ? b.model : undefined }, s);
    return json(out);
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : String(e) }, 502);
  }
}
