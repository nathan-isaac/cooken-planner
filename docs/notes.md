# Notes

Key notes from the user, newest last. Read this first; keep work focused on it.

## Goal

For now: a specific app to plan the user's meals from this data
([raw/2026-11-28-meal-plan.md](raw/2026-11-28-meal-plan.md)).

## Criteria (summary of the raw data; the raw file wins on any conflict)

- Everything is measured in grams.
- 2 meals a day, Mon-Sun: breakfast and lunch. No snacks.
- Daily: 1750-1800 kcal; macros 30% protein / 30% carbs / 40% fat;
  1 lb (454 g) vegetables or at least 40 g fiber; 1/4 cup walnuts (~29 g).
- Wednesday breakfast is a protein shake.
- Eggs at least on Mon, Tue, Thu, Fri; at most 3 eggs per meal.
- Chicken once per week, on Wed, Thu or Fri.
- Fish (salmon, halibut or sardines) once per week, on Wed, Thu or Fri.
- All breakfasts: same kcal and same macro ratio. All lunches: same kcal and same macro ratio.
- Lunch is usually beans and a grain, both bulk batched for the week.
- Meals come from the user's breakfast and lunch lists, adjusted to fit the criteria.
- Ingredients come from the user's organic ingredient list (not all have to be used).

## Working assumptions (to confirm with the user)

- Macro % is share of energy from protein (4 kcal/g), carbs (4 kcal/g, incl. fiber) and fat (9 kcal/g).
- "Same kcal / ratio" tolerance: within 20 kcal and 2 percentage points per macro.
- Daily macro tolerance: within 2 percentage points of 30/30/40.
- Nutrition values per 100 g from USDA FoodData Central unless noted per item.
- Breakfast target 750 kcal at 27/23/50; lunch completes the day (1025 kcal, ~32/35/33) and carries
  the fiber (beans). Auto-fill only offers weeks that pass every rule.

## Tech

- pnpm monorepo, Vite+ (`vp`), TypeScript 7, React 19.
- Styling: Tailwind CSS v4 via `@tailwindcss/vite` (user's choice, 2026-11-28). Palette tokens are CSS
  variables in `apps/planner/src/style.css` (light + dark), exposed to utilities with `@theme inline`.
