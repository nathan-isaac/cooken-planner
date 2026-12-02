# USDA values: Statitrak's catalog

Cooken reads every USDA number from the same USDA database copy as Statitrak: Statitrak's
food catalog file, versioned here at `packages/plan/data/usda/`.

- **The file:** `catalog-2026.10-1.sqlite` (sha256
  `1d99fbfea16865909984eb5df9fee654792dc9802b37b50dbe2297f58a75c9b3`, CC0), built by Statitrak's
  `catalog-build` from FDC Foundation 04/2026, SR Legacy 04/2018 and FNDDS 10/2024.
  `packages/plan/data/usda/catalog.json` names it and its checksum: **the one place to bump** when
  Statitrak bumps its catalog (copy the new file next to it, update `file`, `version`, `sha256`,
  then run `pnpm usda`).
- **Ids:** an ingredient names its food by Statitrak's catalog id (`"usda": "fd:1123"`): `fd:<ndb>`
  Foundation, `sr:<ndb>` SR Legacy, `fn:<food code>` FNDDS. These are stable across USDA releases.
- **Values:** per 100 g as the catalog stores them, the way Statitrak reads them: kcal is USDA's
  energy, or 4c + 4p + 9f where USDA has none (the catalog's `kcal_computed`).
- **Fiber:** the planner tracks fiber, and many Foundation foods have no fiber value (Statitrak
  shows it as unknown). There the fiber comes from the food's SR Legacy twin (same NDB number) in
  the same catalog, or from the entry's `fiberFrom`; the source says so. With neither, it counts as 0.
- **Which food:** Statitrak's pick for the same food. A food in one of Statitrak's families
  (`families.json`) takes the family's food; otherwise an SR Legacy food that has a Foundation
  twin takes the Foundation one, as Statitrak's search shows the Foundation id.
- **Generated values:** `pnpm usda` (`scripts/usda-catalog.ts`) writes
  `packages/plan/data/usda.generated.json` from the catalog. `pnpm validate` runs it with `--check`:
  it fails when the file's checksum or version is wrong, an id is missing from the catalog, the
  generated values differ from the catalog, or an ingredient carries hand-typed USDA values.
- **Not USDA:** labels (Azure gluten flour, McKay's, the protein powder, Vista Hermosa tortillas), estimates (kalamata olives,
  bone broth), the Japanese nori table and plain water keep their own cited values. Recipes
  (seitan, cashew milk) are computed from their parts, which use catalog values where they are USDA.
- Household units (cup, tbsp, egg) are still the grams set per ingredient, not the catalog's portions.

## What changed when Cooken switched (2026-11-29)

Rows whose id or values changed. Hand-typed values that matched the catalog are not listed.

| Ingredient           | Was       | Now       | Why              | Old kcal / P / C / F / fiber    | New kcal / P / C / F / fiber     |
| -------------------- | --------- | --------- | ---------------- | ------------------------------- | -------------------------------- |
| egg                  | sr:1123   | fd:1123   | Foundation twin  | 143 / 12.6 / 0.7 / 9.5 / 0      | 143 / 12.4 / 1 / 10 / 0          |
| butter               | sr:1145   | fd:1145   | Foundation twin  | 717 / 0.8 / 0.1 / 81.1 / 0      | 733.5 / 0 / 0 / 81.5 / 0         |
| yukon-potato-boiled  | sr:11365  | sr:11367  | Statitrak family | 87 / 1.9 / 20.1 / 0.1 / 1.8     | 86 / 1.7 / 20 / 0.1 / 1.8        |
| carrot               | sr:11124  | fd:11124  | Foundation twin  | 41 / 0.9 / 9.6 / 0.2 / 2.8      | 48 / 0.9 / 10.3 / 0.4 / 3.1      |
| garlic               | sr:11215  | fd:11215  | Foundation twin  | 149 / 6.4 / 33.1 / 0.5 / 2.1    | 143 / 6.6 / 28.2 / 0.4 / 2.7     |
| cabbage-green        | sr:11109  | fd:11109  | Foundation twin  | 25 / 1.3 / 5.8 / 0.1 / 2.5      | 31.4 / 1 / 6.4 / 0.2 / 2.5       |
| cabbage-red          | sr:11112  | fd:11112  | Foundation twin  | 31 / 1.4 / 7.4 / 0.2 / 2.1      | 34.1 / 1.2 / 6.8 / 0.2 / 2.1     |
| lettuce-red-leaf     | sr:11257  | fd:11257  | Foundation twin  | 13 / 1.3 / 2.3 / 0.2 / 0.9      | 17.5 / 0.9 / 3.3 / 0.1 / 0.9     |
| lettuce-iceberg      | sr:11252  | fd:11252  | Foundation twin  | 14 / 0.9 / 3 / 0.1 / 1.2        | 17.1 / 0.7 / 3.4 / 0.1 / 1.2     |
| cucumber             | sr:11205  | fd:11205  | Foundation twin  | 15 / 0.7 / 3.6 / 0.1 / 0.5      | 15.9 / 0.6 / 3 / 0.2 / 0.5       |
| mushroom-white       | sr:11260  | fd:11260  | Foundation twin  | 22 / 3.1 / 3.3 / 0.3 / 1        | 31.2 / 2.9 / 4.1 / 0.4 / 1.7     |
| ginger               | sr:11216  | sr:11216  | same food        | 80 / 1.8 / 17.8 / 0.8 / 2       | 80 / 1.8 / 17.8 / 0.8 / 2        |
| onion-yellow         | fd:100253 | fd:100253 | same food        | 38 / 0.8 / 8.6 / 0.1 / 1.9      | 38 / 0.8 / 8.6 / 0.1 / 1.9       |
| tomato-cherry        | fd:100147 | fd:100147 | same food        | 27 / 0.8 / 5.5 / 0.6 / 2.1      | 31 / 0.8 / 5.5 / 0.6 / 2.1       |
| tomato-paste         | sr:11546  | fd:11546  | Foundation twin  | 82 / 4.3 / 18.9 / 0.5 / 4.1     | 104.3 / 4.2 / 20.2 / 0.7 / 4.7   |
| salsa                | sr:6164   | fd:6164   | Foundation twin  | 29 / 1.5 / 6.6 / 0.2 / 1.9      | 34 / 1.4 / 6.7 / 0.2 / 1.8       |
| white-rice-cooked    | sr:20053  | sr:20045  | Statitrak family | 130 / 2.4 / 28.7 / 0.2 / 0      | 130 / 2.7 / 28.2 / 0.3 / 0.4     |
| whole-wheat-flour    | sr:20080  | fd:20080  | Foundation twin  | 340 / 13.2 / 72 / 2.5 / 10.7    | 370 / 15.1 / 71.2 / 2.7 / 10.6   |
| all-purpose-flour    | sr:20081  | fd:20081  | Foundation twin  | 364 / 10.3 / 76.3 / 1 / 2.7     | 366 / 10.9 / 77.3 / 1.5 / 2.7    |
| banana               | sr:9040   | fd:9040   | Foundation twin  | 89 / 1.1 / 22.8 / 0.3 / 2.6     | 98 / 0.7 / 23 / 0.3 / 1.7        |
| grapes               | sr:9132   | fd:100279 | Statitrak family | 69 / 0.7 / 18.1 / 0.2 / 0.9     | 85.9 / 0.9 / 20.2 / 0.2 / 0.9    |
| avocado              | sr:9038   | sr:9037   | Statitrak family | 167 / 2 / 8.6 / 15.4 / 6.8      | 160 / 2 / 8.5 / 14.7 / 6.7       |
| peaches-frozen       | sr:9236   | fd:9236   | Foundation twin  | 39 / 0.9 / 9.5 / 0.2 / 1.5      | 46 / 0.9 / 10.1 / 0.3 / 1.5      |
| sugar                | sr:19335  | fd:19335  | Foundation twin  | 387 / 0 / 100 / 0 / 0           | 401 / 0 / 99.6 / 0.3 / 0         |
| almonds              | sr:12061  | fd:12061  | Foundation twin  | 579 / 21.1 / 21.6 / 49.9 / 12.5 | 625.8 / 21.5 / 20 / 51.1 / 10.8  |
| cashews              | sr:12087  | fd:12087  | Foundation twin  | 553 / 18.2 / 30.2 / 43.9 / 3.3  | 564.7 / 17.4 / 36.3 / 38.9 / 4.1 |
| almond-butter        | sr:12195  | fd:12195  | Foundation twin  | 614 / 21 / 18.8 / 55.5 / 10.3   | 645.5 / 20.8 / 21.2 / 53 / 9.7   |
| flaxseed             | sr:12220  | fd:12220  | Foundation twin  | 534 / 18.3 / 28.9 / 42.2 / 27.3 | 545.1 / 18 / 34.4 / 37.3 / 23.1  |
| chia-seeds           | sr:12006  | fd:12006  | Foundation twin  | 486 / 16.5 / 42.1 / 30.7 / 34.4 | 517.2 / 17 / 38.3 / 32.9 / 34.4  |
| soy-milk-unsweetened | sr:16222  | fd:16222  | Foundation twin  | 33 / 2.9 / 1.7 / 1.6 / 0.5      | 38.5 / 3.5 / 1.3 / 2.1 / 0       |
| milk-whole           | sr:1077   | fd:1077   | Foundation twin  | 61 / 3.1 / 4.8 / 3.2 / 0        | 61 / 3.3 / 4.6 / 3.2 / 0         |
| cheddar              | sr:1009   | fd:1009   | Foundation twin  | 403 / 22.9 / 3.4 / 33.3 / 0     | 409 / 23.3 / 2.4 / 34 / 0        |
| mozzarella-whole     | sr:1026   | fd:1029   | Statitrak family | 299 / 22.2 / 2.4 / 22.1 / 0     | 296 / 23.7 / 4.4 / 20.4 / 0      |
| cottage-cheese       | sr:1012   | fd:1012   | Foundation twin  | 98 / 11.1 / 3.4 / 4.3 / 0       | 102.9 / 11.6 / 4.6 / 4.2 / 0     |
| yogurt-whole-plain   | sr:1116   | fd:1116   | Foundation twin  | 61 / 3.5 / 4.7 / 3.2 / 0        | 78 / 3.8 / 5.6 / 4.5 / 0         |
| salt                 | sr:2047   | fd:2047   | Foundation twin  | 0 / 0 / 0 / 0 / 0               | 0 / 0 / 0 / 0 / 0                |
| garlic-powder        | sr:2020   | sr:2020   | same food        | 331 / 16.6 / 72.7 / 0.7 / 9     | 331 / 16.6 / 72.7 / 0.7 / 9      |
