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
});
