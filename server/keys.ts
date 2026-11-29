import type { KeyState } from '../src/lib/types.js';

/**
 * 🔑 Every key the server can use, for Settings → Keys on the server. Only "set or not" leaves the
 * server, never a value. A row is set when all its env vars have a value.
 */
const KEYS: Omit<KeyState, 'set'>[] = [
  { name: 'Gemini (free AI)', env: ['GEMINI_API_KEY'], for: 'Reads photos and words first; AI recipe pictures', url: 'https://aistudio.google.com/apikey' },
  { name: 'Claude (paid AI)', env: ['ANTHROPIC_API_KEY'], for: 'Backup AI when Gemini is over its limit or fails', url: 'https://console.anthropic.com/settings/keys' },
  { name: 'USDA FoodData Central', env: ['USDA_FDC_API_KEY'], for: '📚 Checks the AI’s numbers; barcodes Open Food Facts doesn’t know', url: 'https://fdc.nal.usda.gov/api-key-signup' },
  { name: 'Nutritionix', env: ['NUTRITIONIX_APP_ID', 'NUTRITIONIX_APP_KEY'], for: '📚 Second food database (optional)', url: 'https://developer.nutritionix.com' },
  { name: 'Edamam', env: ['EDAMAM_APP_ID', 'EDAMAM_APP_KEY'], for: '📚 Third food database (optional)', url: 'https://developer.edamam.com' },
  { name: 'Unsplash', env: ['UNSPLASH_ACCESS_KEY'], for: '🖼️ Recipe photos (looked at first)', url: 'https://unsplash.com/developers' },
  { name: 'Pixabay', env: ['PIXABAY_API_KEY'], for: '🖼️ Recipe photos', url: 'https://pixabay.com/api/docs/' },
  { name: 'Pexels', env: ['PEXELS_API_KEY'], for: '🖼️ Recipe photos', url: 'https://www.pexels.com/api/' },
];

const has = (k: string) => Boolean(process.env[k]?.trim());
export const keyStatus = (): KeyState[] => KEYS.map((k) => ({ ...k, set: k.env.every(has) }));
