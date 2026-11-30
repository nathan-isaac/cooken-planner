# Homemade seitan (gluten): the math

The user's recipe, verbatim: [docs/raw/2026-11-29-seitan-recipe.md](../raw/2026-11-29-seitan-recipe.md).
The planner computes seitan from [packages/plan/data/recipes.json](../../packages/plan/data/recipes.json)
(`ingredientFromRecipe` in `packages/plan/src/recipe.ts`); the tables below are that computation.

## Rule

Per 100 g of cooked seitan = (dough ingredients + the broth the batch soaked up) / cooked batch weight.

- The batch soaks up broth: soaked = cooked weight - raw dough weight, at the broth's makeup.
  Assumptions: the broth is taken at its starting makeup (water that boils off in 45 min partially
  covered would concentrate it a little), and nothing leaches out of the dough into the broth.
- The cooked batch weight is the hinge. **Until it is weighed it is an estimate: 1500 g**, 3x the dry
  gluten flour. That is the yield at which typical 75%-protein gluten matches store-bought
  broth-simmered seitan (WestSoy seitan, USDA FDC 2012995: 24.7 g protein per 100 g). Online yields
  disagree (one calculator gives 1.6-1.8x dry gluten, which is less than this recipe's raw dough
  weight, so it cannot apply to a simmered dough), so treat 1500 g as a placeholder.
- **To make it exact:** weigh the whole cooled, drained batch and put the grams in
  `packages/plan/data/recipes.json` at `cooked.grams` and delete the `estimate` line. The "est."
  mark goes away.

## Sources

| Ingredient                                 | Source                                                                                                                                                                                                                                                           |
| ------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Gluten flour                               | Azure Market Organics Vital Wheat Gluten Flour, Organic (azurestandard.com product 6431): 1/4 cup (30 g) = 104 kcal, 21 g protein, 3.9 g carbs, 0.5 g fat, 0.2 g fiber, 8.1 mg sodium                                                                            |
| Chicken-style seasoning                    | McKay's Chicken Style Instant Broth & Seasoning (vegan), retailer listing of the label (Country Life Natural Foods): 1 tsp (3.5 g) = 10 kcal, 0 g protein, 2 g carbs, 0 g fat, 550 mg sodium. EatThisMuch lists 1 tsp as 4 g, 540 mg. Not read from the package. |
| Onion powder, garlic powder, cayenne, salt | USDA via Statitrak's catalog: sr:2026, sr:2020, sr:2031, fd:2047                                                                                                                                                                                                 |
| Soy sauce                                  | USDA via Statitrak's catalog: sr:16123 (shoyu); 3/4 cup = 191 g (USDA cup = 255 g)                                                                                                                                                                               |
| Water                                      | 0 kcal; 4 qt = 3785 g                                                                                                                                                                                                                                            |

Grams are the recipe's own where it gives them.

## Tables: snapshot of 2026-11-29 at the 1500 g estimate

The planner recomputes these from recipes.json; once a weighed batch replaces the estimate, the
numbers below are out of date (the rule above still holds).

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

|                                           |    g |      kcal |  protein |   carbs |     fat |   fiber |
| ----------------------------------------- | ---: | --------: | -------: | ------: | ------: | ------: |
| Dough                                     | 1043 |    1919.7 |    353.2 |   104.2 |     8.7 |     6.4 |
| Broth soaked up (457 / 4044 of the broth) |  457 |      34.7 |      2.1 |     5.9 |     0.2 |     0.5 |
| **Cooked batch**                          | 1500 |    1954.4 |    355.3 |   110.1 |     8.9 |     7.0 |
| **Per 100 g**                             |  100 | **130.3** | **23.7** | **7.3** | **0.6** | **0.5** |

Sodium (not tracked by the planner): dough 8,678 mg (salt 2,713, seasoning 5,814), broth soaked up
1,968 mg (the broth is 4.3 mg/g, mostly soy sauce and seasoning), so about **710 mg per 100 g**.

How the cooked weight moves it: 1300 g gives 149 kcal and 27.3 g protein per 100 g; 1700 g gives
116 kcal and 21.0 g protein.

## Compared with the old entry

| per 100 g                                                                          |  kcal | protein | carbs | fat | fiber |
| ---------------------------------------------------------------------------------- | ----: | ------: | ----: | --: | ----: |
| Old: USDA vital wheat gluten, cooked = 3x dry gluten, broth and seasonings ignored | 123.3 |    25.1 |   4.6 | 0.6 |   0.2 |
| New: this recipe, Azure gluten, McKay's, 1500 g cooked                             | 130.3 |    23.7 |   7.3 | 0.6 |   0.5 |

Protein is lower because Azure's gluten flour is 70% protein (USDA's is 75%). Carbs and kcal are
higher because the seasoning, the onion and garlic powder and the soaked-up broth are now counted.
