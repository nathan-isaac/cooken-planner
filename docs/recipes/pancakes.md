# Homemade whole wheat pancakes: the math

The user's recipe (2026-12-05), one batch: 2 cups whole wheat flour, 2 tbsp sugar, 2 tsp baking
powder, 1 tsp salt, 3 tbsp oil, 2 1/4 cups water. Grams per pancake vary, so pancakes are logged in
grams of the finished product; the user cuts a pancake to match the grams.

The planner computes pancakes from [packages/plan/data/recipes.json](../../packages/plan/data/recipes.json)
(`ingredientFromRecipe` in `packages/plan/src/recipe.ts`); the tables below are that computation.

## Rule

Per 100 g of cooked pancakes = batter ingredients / cooked batch weight. Nothing is soaked up; the
water that cooks off on the griddle only makes the rest denser.

- The cooked batch weight is the hinge. **Estimate: 725 g**, about 15% of the 853.8 g batter cooked
  off as steam (thin pancakes on a griddle typically lose 10-20%). The planner marks pancakes "est."
  until a batch is weighed.
- **To weigh:** put the whole cooked batch on the scale, then in `packages/plan/data/recipes.json` at
  `pancakes-whole-wheat-homemade` set `cooked.grams`, replace `cooked.estimate` with
  `cooked.weighed` (the date) and an optional `cooked.note`.

## Grams used (USDA household weights)

| Ingredient              | Amount     | Weight used      |    g | Source                             |
| ----------------------- | ---------- | ---------------- | ---: | ---------------------------------- |
| Whole wheat flour       | 2 cups     | 120 g a cup      |  240 | USDA sr:20080 cup; values fd:20080 |
| Cane sugar (granulated) | 2 tbsp     | 188 g a cup / 16 | 23.5 | USDA fd:19335 cup                  |
| Baking powder           | 2 tsp      | 4.6 g a tsp      |  9.2 | USDA sr:18369 tsp                  |
| Salt, table             | 1 tsp      | 6.1 g a tsp      |  6.1 | USDA fd:2047 tsp                   |
| Avocado oil             | 3 tbsp     | 14 g a tbsp      |   42 | USDA sr:4581 tbsp                  |
| Water                   | 2 1/4 cups | 237 g a cup      |  533 | water                              |

Cups of flour are estimates: a cup scooped and packed can weigh 20% more than one spooned and
levelled. The oil is avocado oil, as in the meal list's pancake note ("3 Tbsp avocado oil"); the
user's message said 1 tsp salt (the meal list's note said 1/2 tsp), so 1 tsp is used.

## Tables: snapshot of 2026-12-05 at the estimated 725 g

| Batter                      |     g |      kcal | protein |    carbs |     fat |   fiber |
| --------------------------- | ----: | --------: | ------: | -------: | ------: | ------: |
| Whole wheat flour           |   240 |     888.0 |    36.2 |    170.9 |     6.6 |    25.4 |
| Cane sugar (granulated)     |  23.5 |      94.2 |     0.0 |     23.4 |     0.1 |     0.0 |
| Baking powder               |   9.2 |       4.9 |     0.0 |      2.5 |     0.0 |     0.0 |
| Salt, table                 |   6.1 |       0.0 |     0.0 |      0.0 |     0.0 |     0.0 |
| Avocado oil                 |    42 |     371.3 |     0.0 |      0.0 |    42.0 |     0.0 |
| Water                       |   533 |       0.0 |     0.0 |      0.0 |     0.0 |     0.0 |
| **Batter**                  | 853.8 |    1358.4 |    36.2 |    196.8 |    48.6 |    25.5 |
| **Per 100 g, 725 g cooked** |   100 | **187.4** | **5.0** | **27.1** | **6.7** | **3.5** |

How the cooked weight moves it, per 100 g:

| Cooked batch   |  kcal | protein | carbs | fat | fiber |
| -------------- | ----: | ------: | ----: | --: | ----: |
| 650 g          | 209.0 |     5.6 |  30.3 | 7.5 |   3.9 |
| 700 g          | 194.1 |     5.2 |  28.1 | 6.9 |   3.6 |
| 725 g (est.)   | 187.4 |     5.0 |  27.1 | 6.7 |   3.5 |
| 750 g          | 181.1 |     4.8 |  26.2 | 6.5 |   3.4 |
| 800 g          | 169.8 |     4.5 |  24.6 | 6.1 |   3.2 |
| 853.8 g (none) | 159.1 |     4.2 |  23.1 | 5.7 |   3.0 |
