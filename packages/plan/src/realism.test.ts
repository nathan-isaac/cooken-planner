import { describe, expect, it } from "vite-plus/test";
import realism from "../data/realism.json";
import { mealFromTemplate, MEALS, plausible, ratioLimits, TABLE, type Meal } from "./index.ts";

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

  it("keeps every row that scales within its food's own range, when the food has one", () => {
    for (const t of MEALS)
      for (const item of t.items) {
        const range = TABLE.get(item.ingredient)!.range;
        if (item.fixed || !range) continue;
        const where = `${t.id}: ${item.ingredient} ${item.min}-${item.max} g, not in ${range.min}-${range.max} g`;
        expect(item.min! >= range.min && item.max! <= range.max, where).toBe(true);
      }
  });

  it("lets the fit reach every ratio over the whole range of its other side (rice to beans)", () => {
    for (const t of MEALS)
      for (const { rule, part, of } of ratioLimits(t.items, TABLE)) {
        const sum = (rows: number[], key: "min" | "max") =>
          rows.reduce((g, i) => g + (t.items[i]![key] ?? t.items[i]!.grams), 0);
        // Rice bounds cover the band at the fewest and the most beans.
        expect(sum(part, "min"), t.id).toBeLessThanOrEqual(rule.min * sum(of, "min"));
        expect(sum(part, "max"), t.id).toBeGreaterThanOrEqual(rule.max * sum(of, "max"));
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

  it("wants cooked rice at 1/4 to 1/3 of the cooked beans when a meal has both", () => {
    const beans = (rice: number, grams = 180) =>
      withGrams(withGrams(plate, "brown-rice-cooked", rice), "black-beans-cooked", grams);
    expect(rules(beans(45))).not.toContain("ratio");
    expect(rules(beans(60))).not.toContain("ratio");
    expect(rules(beans(44))).toContain("ratio");
    expect(rules(beans(180))).toContain("ratio");
    const { problems } = plausible(beans(130), MEALS, TABLE);
    expect(problems.find((p) => p.rule === "ratio")?.detail).toBe(
      "rice 130 g is 72% of the beans 180 g, not 25-33%",
    );
    // Rice with no beans, or beans with no rice, is no ratio at all.
    expect(rules(mealFromTemplate(template("sardine-donburi")))).not.toContain("ratio");
    expect(rules(mealFromTemplate(template("lentil-burgers")))).not.toContain("ratio");
    const salad = mealFromTemplate(template("pizza-squash"));
    const rice = (grams: number) =>
      rules({ ...salad, items: [...salad.items, { ingredient: "white-rice-cooked", grams }] });
    expect(rice(100)).toContain("ratio");
    expect(rice(45)).not.toContain("ratio");
  });

  it("checks a meal's share of the day's kcal only when given the day", () => {
    const kcal = 983;
    expect(rules(plate)).not.toContain("kcal");
    expect(rules(plate, kcal / 0.5)).not.toContain("kcal");
    expect(rules(plate, kcal / 0.3)).toContain("kcal");
    expect(rules(plate, kcal / 0.7)).toContain("kcal");
  });
});
