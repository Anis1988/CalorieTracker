# Calorie Tracker

Snap a photo of your food: the AI lists every food and drink with its portion, calories, protein, carbs, fat, fiber and sugar. Check it, fix it, save it, and track your days, water and weight. Phone-first; add it to your Home Screen.

## Set up (once)

1. On [vercel.com](https://vercel.com): **Add New → Project**, import `Anis1988/CalorieTracker` (framework: Vite, settings are in `vercel.json`).
2. **Storage → Upstash for Redis** (free) → create it and connect it to this project (it adds its own keys).
3. **Settings → Environment Variables**:
   - `APP_ACCESS_TOKEN`: a long secret code you make up (you type it once on each device).
   - `GEMINI_API_KEY`: free from [Google AI Studio](https://aistudio.google.com/apikey).
   - `ANTHROPIC_API_KEY` (optional, paid backup): from [console.anthropic.com](https://console.anthropic.com).
   - `USDA_FDC_API_KEY` (optional, free): checks the AI's numbers against USDA FoodData Central and finds US packaged food by barcode when Open Food Facts doesn't know it. Get one at [fdc.nal.usda.gov/api-key-signup](https://fdc.nal.usda.gov/api-key-signup) (1,000 requests an hour; `DEMO_KEY` works for a quick test only). Optional alternatives, used after USDA: `NUTRITIONIX_APP_ID` + `NUTRITIONIX_APP_KEY` ([nutritionix.com/business/api](https://www.nutritionix.com/business/api)), `EDAMAM_APP_ID` + `EDAMAM_APP_KEY` (Nutrition Analysis API, [developer.edamam.com](https://developer.edamam.com/edamam-nutrition-api)). Without any of them the check is skipped.
   - `PEXELS_API_KEY` (optional, free): recipe photos, from [pexels.com/api](https://www.pexels.com/api/) (or `PIXABAY_API_KEY`). Without one, photos come from Wikimedia Commons.
4. **Deployments → Redeploy**. Open the site and type your access code.

## Run on your computer

```
cp .env.example .env.local   # put your keys in it
npm install
npm run dev
```

Without Upstash keys, `npm run dev` keeps data in `.local/store.json`.
