import { describe, expect, it } from "vite-plus/test";
import realism from "../data/realism.json";
import { mealFromTemplate, MEALS, plausible, TABLE, type Meal } from "./index.ts";

const template = (id: string) => MEALS.find((t) => t.id === id)!;
const rules = (meal: Meal, dayKcal?: number) =>
  plausible(meal, MEALS, TABLE, dayKcal ? { kcal: dayKcal, meals: 2 } : undefined).problems.map(
    (p) => p.rule,
  );
const withGrams = (meal: Meal, ingredient: string, grams: number): Meal => ({
  ...meal,
  items: meal.items.map((p) => (p.ingredient === ingredient ? { ...p, grams } : p)),
});

describe("the meal list", () => {
  it("gives every row a role, and every row that scales absolute bounds around its recipe grams", () => {
    for (const t of MEALS)
      for (const item of t.items) {
        const where = `${t.id}: ${item.ingredient}`;
        expect(Object.keys(realism.roles), where).toContain(item.role);
        if (item.fixed) continue;
        expect(item.min, where).toBeGreaterThanOrEqual(1);
        expect(item.min, where).toBeLessThanOrEqual(item.grams);
        expect(item.max, where).toBeGreaterThanOrEqual(item.grams);
      }
  });

  it("has every meal's own recipe pass the realism gate", () => {
    for (const t of MEALS) expect(rules(mealFromTemplate(t)), t.id).toEqual([]);
  });
});

describe("the realism gate", () => {
  const shake = mealFromTemplate(template("protein-shake"));
  const plate = mealFromTemplate(template("black-beans-rice"));

  it("wants a shake to keep 240 g of liquid and half its weight liquid", () => {
    expect(rules(withGrams(shake, "soy-milk-unsweetened", 240))).toEqual([]);
    // 250 g of liquid in a 480 g shake is enough by grams but not by share once the fruit grows.
    const fruity = withGrams(withGrams(shake, "soy-milk-unsweetened", 250), "banana", 180);
    expect(rules(fruity)).toContain("liquid");
  });

  it("caps a meal's weight by its kind", () => {
    expect(rules(withGrams(plate, "broccoli-boiled", 700))).toContain("size");
    expect(rules(withGrams(shake, "soy-milk-unsweetened", 600))).toContain("size");
  });

  it("wants enough protein in a meal", () => {
    const lean = { ...plate, items: plate.items.filter((p) => p.ingredient !== "seitan-homemade") };
    expect(rules(withGrams(lean, "black-beans-cooked", 100))).toContain("protein");
  });

  it("bounds an added row by its food's own range when it has one, else by its role's", () => {
    const added = (ingredient: string, grams: number) =>
      rules({ ...plate, items: [...plate.items, { ingredient, grams }] });
    expect(added("avocado", 120)).not.toContain("row");
    expect(added("avocado", 250)).toContain("row");
    expect(added("butter", 120)).toContain("row");
  });

  it("keeps every row within its bounds", () => {
    expect(rules(withGrams(plate, "olive-oil-ev", 200))).toContain("row");
    expect(rules(withGrams(plate, "olive-oil-ev", 1))).toContain("row");
  });

  it("checks a meal's share of the day's kcal only when given the day", () => {
    const kcal = 983;
    expect(rules(plate)).not.toContain("kcal");
    expect(rules(plate, kcal / 0.5)).not.toContain("kcal");
    expect(rules(plate, kcal / 0.3)).toContain("kcal");
    expect(rules(plate, kcal / 0.7)).toContain("kcal");
  });
});
