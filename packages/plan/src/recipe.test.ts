import { describe, expect, it } from "vite-plus/test";
import { TABLE } from "./data.ts";
import { ingredientFromRecipe, type Recipe } from "./recipe.ts";

const per = (id: string) => TABLE.get(id)!.per100g;
const recipe = (cooked: number, estimate?: string): Recipe => ({
  id: "test-seitan",
  name: "Test seitan",
  group: "protein",
  source: "test",
  batch: [
    { ingredient: "vital-wheat-gluten", grams: 100 },
    { ingredient: "water", grams: 100 },
  ],
  cookingLiquid: [
    { ingredient: "water", grams: 900 },
    { ingredient: "soy-sauce", grams: 100 },
  ],
  cooked: { grams: cooked, ...(estimate ? { estimate } : {}) },
});

describe("an ingredient made from a recipe", () => {
  it("is the batch plus the cooking liquid it soaked up, per 100 g of cooked weight", () => {
    // 200 g raw, 300 g cooked: it soaked up 100 g of liquid that is 10% soy sauce.
    const made = ingredientFromRecipe(recipe(300), TABLE);
    const protein = per("vital-wheat-gluten").protein + per("soy-sauce").protein / 10;
    expect(made.per100g.protein).toBeCloseTo(protein / 3);
    expect(made.per100g.kcal).toBeCloseTo(
      (per("vital-wheat-gluten").kcal + per("soy-sauce").kcal / 10) / 3,
    );
  });

  it("soaks up nothing when it weighs less cooked than raw", () => {
    const made = ingredientFromRecipe(recipe(160), TABLE);
    expect(made.per100g.protein).toBeCloseTo((per("vital-wheat-gluten").protein * 100) / 160);
  });

  it("is marked an estimate until the cooked batch is weighed", () => {
    expect(ingredientFromRecipe(recipe(300, "not weighed yet"), TABLE).estimate).toBe(
      "not weighed yet",
    );
    expect(ingredientFromRecipe(recipe(300), TABLE).estimate).toBeUndefined();
  });

  it("comes into the table from the user's recipes", () => {
    for (const id of ["seitan-homemade", "cashew-milk-homemade"])
      expect(TABLE.get(id)?.source.name, id).toMatch(/^Your recipe/);
    // Cashew milk is 1 part cashews to 8 parts water, all of it kept.
    expect(TABLE.get("cashew-milk-homemade")!.per100g.fat).toBeCloseTo(per("cashews").fat / 9);
  });

  it("is exact once the user weighs the cooked batch, and says when it was weighed", () => {
    const seitan = TABLE.get("seitan-homemade")!;
    expect(seitan.estimate).toBeUndefined();
    expect(seitan.source.name).toBe("Your recipe");
    expect(seitan.source.description).toContain("2150 g cooked (weighed 2026-11-30)");
  });

  it("makes whole wheat pancakes per 100 g of the cooked batch, as weighed (796 g, 2026-12-06)", () => {
    // The user's batch (2026-12-05) in grams by USDA household weights.
    const batch = {
      "whole-wheat-flour": 240, // 2 cups, 120 g a cup (sr:20080)
      sugar: 23.5, // 2 tbsp, 188 g a cup (fd:19335)
      "baking-powder": 9.2, // 2 tsp, 4.6 g a tsp (sr:18369)
      salt: 6.1, // 1 tsp, 6.1 g a tsp (fd:2047)
      "avocado-oil": 42, // 3 tbsp, 14 g a tbsp (sr:4581)
      water: 533, // 2 1/4 cups, 237 g a cup
    };
    const pancakes = TABLE.get("pancakes-whole-wheat-homemade")!;
    const sum = (k: "kcal" | "protein" | "carbs" | "fat" | "fiber") =>
      Object.entries(batch).reduce((n, [id, g]) => n + (per(id)[k] * g) / 100, 0);
    const cooked = 796;
    for (const k of ["kcal", "protein", "carbs", "fat", "fiber"] as const)
      expect(pancakes.per100g[k], k).toBeCloseTo((sum(k) / cooked) * 100);
    expect(pancakes.estimate).toBeUndefined();
    expect(pancakes.source.name).toBe("Your recipe");
    expect(pancakes.source.description).toContain(
      "853.8 g raw batch, 796 g cooked (weighed 2026-12-06)",
    );
    expect(pancakes.group).toBe("grain");
    // Logged in grams of finished pancakes: no unit, no whole count.
    expect(pancakes.whole).toBeUndefined();
    expect(pancakes.units).toBeUndefined();
    expect(pancakes.range).toEqual({ min: 50, max: 400, grams: 150 });
  });
});
