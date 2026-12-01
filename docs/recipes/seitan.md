# Homemade seitan (gluten): the math

The user's recipe, verbatim: [docs/raw/2026-11-29-seitan-recipe.md](../raw/2026-11-29-seitan-recipe.md).
The planner computes seitan from [packages/plan/data/recipes.json](../../packages/plan/data/recipes.json)
(`ingredientFromRecipe` in `packages/plan/src/recipe.ts`); the tables below are that computation.

## Rule

Per 100 g of cooked seitan = (dough ingredients + the broth the batch soaked up) / cooked batch weight.

- The batch soaks up broth: soaked = cooked weight - raw dough weight, at the broth's makeup.
  Assumptions: the broth is taken at its starting makeup (water that boils off in 45 min partially
  covered would concentrate it a little), and nothing leaches out of the dough into the broth.
- The cooked batch weight is the hinge. **Weighed 2026-11-30: 2150 g** (4.3x the dry gluten flour).
  The user weighed the whole batch while still warm: the scale read 2152 g, then 2148 g as moisture
  evaporated; the user put it at "around 2 kg + 150 g". It keeps losing a little water as it cools,
  so a fully cooled batch may weigh slightly less (a lower weight means more per 100 g, see below).
- Before that it was an estimate, 1500 g (3x the dry gluten flour, the yield at which typical
  75%-protein gluten matches store-bought broth-simmered seitan, WestSoy, USDA FDC 2012995: 24.7 g
  protein per 100 g), and the planner marked it "est.". The weighed batch replaced it.
- **To re-weigh:** put the grams and date in `packages/plan/data/recipes.json` at `cooked.grams` and
  `cooked.weighed`.

## Sources

| Ingredient                                 | Source                                                                                                                                                                                                                                                           |
| ------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Gluten flour                               | Azure Market Organics Vital Wheat Gluten Flour, Organic (azurestandard.com product 6431): 1/4 cup (30 g) = 104 kcal, 21 g protein, 3.9 g carbs, 0.5 g fat, 0.2 g fiber, 8.1 mg sodium                                                                            |
| Chicken-style seasoning                    | McKay's Chicken Style Instant Broth & Seasoning (vegan), retailer listing of the label (Country Life Natural Foods): 1 tsp (3.5 g) = 10 kcal, 0 g protein, 2 g carbs, 0 g fat, 550 mg sodium. EatThisMuch lists 1 tsp as 4 g, 540 mg. Not read from the package. |
| Onion powder, garlic powder, cayenne, salt | USDA via Statitrak's catalog: sr:2026, sr:2020, sr:2031, fd:2047                                                                                                                                                                                                 |
| Soy sauce                                  | USDA via Statitrak's catalog: sr:16123 (shoyu); 3/4 cup = 191 g (USDA cup = 255 g)                                                                                                                                                                               |
| Water                                      | 0 kcal; 4 qt = 3785 g                                                                                                                                                                                                                                            |

Grams are the recipe's own where it gives them.

## Tables: snapshot of 2026-11-30 at the weighed 2150 g

The planner recomputes these from recipes.json; if the batch is re-weighed, the numbers below are out
of date (the rule above still holds).

| Dough (batch)                                 |    g |   kcal | protein | carbs | fat | fiber |
| --------------------------------------------- | ---: | -----: | ------: | ----: | --: | ----: |
| Gluten flour, organic (Azure Market Organics) |  500 | 1733.5 |   350.0 |  65.0 | 8.3 |   3.4 |
| Chicken-style seasoning, vegan (McKay's)      |   37 |  105.7 |     0.0 |  21.1 | 0.0 |   0.0 |
| Onion powder                                  |   12 |   40.9 |     1.2 |   9.5 | 0.1 |   1.8 |
| Garlic powder                                 |   11 |   36.4 |     1.8 |   8.0 | 0.1 |   1.0 |
| Salt, table                                   |    7 |    0.0 |     0.0 |   0.0 | 0.0 |   0.0 |
| Cayenne pepper                                |    1 |    3.2 |     0.1 |   0.6 | 0.2 |   0.3 |
| Water                                         |  475 |    0.0 |     0.0 |   0.0 | 0.0 |   0.0 |
| **Total**                                     | 1043 | 1919.7 |   353.2 | 104.2 | 8.7 |   6.4 |

| Broth (cooking liquid)                   |    g |  kcal | protein | carbs | fat | fiber |
| ---------------------------------------- | ---: | ----: | ------: | ----: | --: | ----: |
| Water                                    | 3785 |   0.0 |     0.0 |   0.0 | 0.0 |   0.0 |
| Soy sauce (shoyu)                        |  191 | 101.2 |    15.5 |   9.4 | 1.1 |   1.5 |
| Chicken-style seasoning, vegan (McKay's) |   44 | 125.7 |     0.0 |  25.1 | 0.0 |   0.0 |
| Onion powder                             |   12 |  40.9 |     1.2 |   9.5 | 0.1 |   1.8 |
| Garlic powder                            |   11 |  36.4 |     1.8 |   8.0 | 0.1 |   1.0 |
| Cayenne pepper                           |    1 |   3.2 |     0.1 |   0.6 | 0.2 |   0.3 |
| **Total**                                | 4044 | 307.4 |    18.7 |  52.6 | 1.5 |   4.6 |

|                                            |    g |     kcal |  protein |   carbs |     fat |   fiber |
| ------------------------------------------ | ---: | -------: | -------: | ------: | ------: | ------: |
| Dough                                      | 1043 |   1919.7 |    353.2 |   104.2 |     8.7 |     6.4 |
| Broth soaked up (1107 / 4044 of the broth) | 1107 |     84.2 |      5.1 |    14.4 |     0.4 |     1.3 |
| **Cooked batch**                           | 2150 |   2003.9 |    358.3 |   118.6 |     9.1 |     7.7 |
| **Per 100 g**                              |  100 | **93.2** | **16.7** | **5.5** | **0.4** | **0.4** |

Sodium (not tracked by the planner): dough 8,678 mg (salt 2,713, seasoning 5,814), broth soaked up
4,767 mg (the broth is 4.3 mg/g, mostly soy sauce and seasoning), so about **625 mg per 100 g**.

How the cooked weight moves it: 2000 g gives 100 kcal and 17.9 g protein per 100 g; 2100 g gives
95 kcal and 17.0 g protein.

## Weighed (2150 g) vs the 1500 g estimate

| per 100 g        |  kcal | protein | carbs |  fat | fiber |
| ---------------- | ----: | ------: | ----: | ---: | ----: |
| Estimate, 1500 g | 130.3 |    23.7 |   7.3 |  0.6 |   0.5 |
| Weighed, 2150 g  |  93.2 |    16.7 |   5.5 |  0.4 |   0.4 |
| Change           | -37.1 |    -7.0 |  -1.8 | -0.2 |  -0.1 |
| Change, %        |  -28% |    -30% |  -25% | -28% |  -23% |

The batch holds 650 g more water than assumed (it soaked up 1107 g of broth, not 457 g), so every
100 g is about 30% less dense: about 7 g less protein per 100 g. The broth adds a little back to
carbs and fiber, which is why they drop a bit less than protein. To eat the same 23.7 g of protein
as 100 g did under the estimate takes about 142 g now.

## Compared with the old entry

| per 100 g                                                                          |  kcal | protein | carbs | fat | fiber |
| ---------------------------------------------------------------------------------- | ----: | ------: | ----: | --: | ----: |
| Old: USDA vital wheat gluten, cooked = 3x dry gluten, broth and seasonings ignored | 123.3 |    25.1 |   4.6 | 0.6 |   0.2 |
| This recipe, Azure gluten, McKay's, 1500 g cooked (estimate)                       | 130.3 |    23.7 |   7.3 | 0.6 |   0.5 |
| This recipe, weighed 2150 g cooked (current)                                       |  93.2 |    16.7 |   5.5 | 0.4 |   0.4 |

At the same 1500 g, protein is lower because Azure's gluten flour is 70% protein (USDA's is 75%),
and carbs and kcal are higher because the seasoning, the onion and garlic powder and the soaked-up
broth are counted. The weighed batch is much wetter than 3x, so it is lower on everything.
