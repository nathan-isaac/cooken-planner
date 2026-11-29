import { describe, expect, it } from "vite-plus/test";
import {
  chooseMeal,
  EMPTY_DAY,
  evaluateDay,
  macroGroup,
  matchSwap,
  MEALS,
  NO_LOCKS,
  swapInDay,
  swapIngredient,
  swapSuggestions,
  TABLE,
  type Portion,
} from "./index.ts";

const per = (id: string) => TABLE.get(id)!.per100g;
const match = (from: Portion, to: string) => matchSwap(from, TABLE.get(to)!, TABLE);

describe("matching a swapped ingredient", () => {
  it("keeps the carbs of a carb row (quinoa for brown rice)", () => {
    const from = { ingredient: "quinoa-cooked", grams: 180 };
    const m = match(from, "brown-rice-cooked");
    const carbs = (id: string, g: number) => (per(id).carbs * g) / 100;
    expect(carbs("brown-rice-cooked", m.grams)).toBeCloseTo(carbs("quinoa-cooked", 180), 0);
    expect(m.kcalChange).toBeCloseTo(
      (per("brown-rice-cooked").kcal * m.grams) / 100 - (per("quinoa-cooked").kcal * 180) / 100,
    );
  });

  it("keeps the protein of a protein row and the fat of a fat row", () => {
    const chicken = match({ ingredient: "chicken-breast-roasted", grams: 150 }, "seitan-homemade");
    expect((per("seitan-homemade").protein * chicken.grams) / 100).toBeCloseTo(
      (per("chicken-breast-roasted").protein * 150) / 100,
      0,
    );
    const nuts = match({ ingredient: "walnuts", grams: 29 }, "almonds");
    expect((per("almonds").fat * nuts.grams) / 100).toBeCloseTo((per("walnuts").fat * 29) / 100, 0);
  });

  it("keeps the grams of a seasoning", () => {
    expect(match({ ingredient: "cinnamon", grams: 2 }, "basil").grams).toBe(2);
  });

  it("matches kcal when the row's macro is only a trace in the new ingredient", () => {
    const broth = match({ ingredient: "quinoa-cooked", grams: 56 }, "bone-broth-beef");
    expect(Math.abs(broth.kcalChange)).toBeLessThan(per("bone-broth-beef").kcal / 100);
  });

  it("matches kcal when the new ingredient has none of the row's macro", () => {
    expect(per("sugar").fat).toBe(0);
    const m = match({ ingredient: "olive-oil-ev", grams: 10 }, "sugar");
    expect(Math.abs(m.kcalChange)).toBeLessThan(per("sugar").kcal / 100);
  });
});

describe("swap suggestions", () => {
  it("offers the same macro group: same kind of food first, then closest in amount", () => {
    const from = { ingredient: "quinoa-cooked", grams: 180 };
    const list = swapSuggestions(from, TABLE);
    expect(list.length).toBeGreaterThan(0);
    expect(list.some((s) => s.ingredient.id === "quinoa-cooked")).toBe(false);
    expect(list.every((s) => macroGroup(s.ingredient) === "carbs")).toBe(true);
    const grains = list.filter((s) => s.ingredient.group === "grain");
    expect(list.slice(0, grains.length)).toEqual(grains);
    const gaps = grains.map((s) => Math.abs(Math.log(s.grams / 180)));
    expect(gaps).toEqual([...gaps].sort((a, b) => a - b));
    expect(list.map((s) => s.ingredient.id)).toContain("brown-rice-cooked");
  });
});

describe("swapping a row", () => {
  it("replaces only that row, in place, at the matched amount", () => {
    const meal = {
      template: "t",
      name: "t",
      items: [
        { ingredient: "egg", grams: 150 },
        { ingredient: "quinoa-cooked", grams: 180 },
        { ingredient: "walnuts", grams: 29 },
      ],
    };
    const next = swapIngredient(meal, 1, "brown-rice-cooked", TABLE);
    expect(next.items.map((p) => p.ingredient)).toEqual(["egg", "brown-rice-cooked", "walnuts"]);
    expect(next.items[1]!.grams).toBe(match(meal.items[1]!, "brown-rice-cooked").grams);
    expect(next.items[0]).toEqual(meal.items[0]);
    expect(next.items[2]).toEqual(meal.items[2]);
  });
});

describe("swapping a row in a planned day", () => {
  const day = chooseMeal(
    "lunch",
    MEALS.find((t) => t.id === "halibut-garlic-dill")!,
    EMPTY_DAY,
    NO_LOCKS,
    MEALS,
    TABLE,
  );
  const quinoa = day.lunch!.items.findIndex((p) => p.ingredient === "quinoa-cooked");
  const swap = (locks = NO_LOCKS, fitted = true) =>
    swapInDay(day, locks, fitted, "lunch", quinoa, "brown-rice-cooked", MEALS, TABLE);

  it("re-fits the day when the meal is unlocked and the day was auto-fitted", () => {
    const result = swap();
    expect(result.refitted).toBe(true);
    expect(result.plan.lunch!.items[quinoa]!.ingredient).toBe("brown-rice-cooked");
    expect(evaluateDay(result.plan, TABLE).checks.filter((c) => !c.pass)).toEqual([]);
  });

  it("only swaps the row after hand edits or when the meal is locked", () => {
    const plain = swapIngredient(day.lunch!, quinoa, "brown-rice-cooked", TABLE);
    for (const result of [swap(NO_LOCKS, false), swap({ breakfast: false, lunch: true })]) {
      expect(result.refitted).toBe(false);
      expect(result.plan.lunch).toEqual(plain);
      expect(result.plan.breakfast).toEqual(day.breakfast);
    }
  });
});
