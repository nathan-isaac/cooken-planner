import { describe, expect, it } from "vite-plus/test";
import realism from "../data/realism.json";
import {
  mealFromTemplate,
  MEALS,
  plausible,
  ratioLimits,
  ratioRange,
  rowSpec,
  TABLE,
  type Meal,
} from "./index.ts";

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
        // Rice bounds cover the band at the fewest and the most beans; protein powder (a most,
        // no least) fits under its share of the fewest liquid or yogurt.
        if (rule.min === undefined) {
          expect(sum(part, "min"), t.id).toBeLessThanOrEqual(rule.max * sum(of, "min"));
          continue;
        }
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

  describe("protein powder (2026-12-05)", () => {
    const powder = "vegan-protein-vanilla";
    // The label's serving is one scoop: 35 g, so 2 scoops are 70 g.
    const scoop = TABLE.get(powder)!.units!.serving!;
    const meal = (items: [string, number][]): Meal => ({
      template: "adhoc:test",
      name: "test",
      items: items.map(([ingredient, grams]) => ({ ingredient, grams })),
    });
    const fruit: [string, number][] = [
      ["banana", 100],
      ["walnuts", 29],
    ];

    it("caps it at 2 scoops a meal, the label's 35 g each, in a shake or in yogurt", () => {
      expect(scoop).toBe(35);
      const shake = (g: number) =>
        rules(meal([["soy-milk-unsweetened", 500], [powder, g], ...fruit]));
      const bowl = (g: number) => rules(meal([["yogurt-whole-plain", 400], [powder, g], ...fruit]));
      for (const check of [shake, bowl]) {
        expect(check(70)).not.toContain("powder");
        expect(check(71)).toContain("powder");
      }
      // Every meal on the list keeps its powder row within 2 scoops.
      for (const t of MEALS)
        for (const item of t.items)
          if (item.ingredient === powder)
            expect(item.max ?? item.grams, t.id).toBeLessThanOrEqual(70);
    });

    it("counts every powder row toward the 2 scoops: a row may take what the others leave", () => {
      // 50 g in the yogurt and 15 g more is within 2 scoops; neither row is cut to half of them.
      const rows = meal([
        ["yogurt-whole-plain", 400],
        [powder, 50],
        [powder, 15],
      ]).items;
      expect(rules({ template: "adhoc:test", name: "test", items: rows })).not.toContain("powder");
      expect(ratioRange(rows, 1, TABLE).max).toBe(55);
      expect(ratioRange(rows, 2, TABLE).max).toBe(20);
    });

    it("never lets it be a bare row: it needs a shake's liquid or yogurt", () => {
      const pancakes: [string, number][] = [["pancakes-whole-wheat-homemade", 150], ...fruit];
      expect(rules(meal([...pancakes, [powder, 35]]))).toContain("carrier");
      expect(rules(meal([...pancakes, [powder, 35], ["soy-milk-unsweetened", 240]]))).not.toContain(
        "carrier",
      );
      expect(rules(meal([...pancakes, [powder, 35], ["yogurt-whole-plain", 140]]))).not.toContain(
        "carrier",
      );
      // A splash is no shake: under 240 g of liquid, with no yogurt.
      expect(rules(meal([...pancakes, [powder, 20], ["soy-milk-unsweetened", 200]]))).toContain(
        "carrier",
      );
    });

    it("wants at least 5 g of liquid or 4 g of yogurt for each gram", () => {
      const shake = (liquid: number, g: number) =>
        rules(meal([["soy-milk-unsweetened", liquid], [powder, g], ...fruit]));
      expect(shake(300, 60)).not.toContain("ratio");
      expect(shake(300, 61)).toContain("ratio");
      const bowl = (yogurt: number, g: number) =>
        rules(meal([["yogurt-whole-plain", yogurt], [powder, g], ...fruit]));
      expect(bowl(200, 50)).not.toContain("ratio");
      expect(bowl(200, 51)).toContain("ratio");
      const { problems } = plausible(
        meal([
          ["yogurt-whole-plain", 200],
          [powder, 60],
        ]),
        MEALS,
        TABLE,
      );
      expect(problems.find((p) => p.rule === "ratio")?.detail).toBe(
        "protein powder 60 g is 30% of the yogurt 200 g, not over 25%",
      );
    });

    it("fails the pancake breakfast the user got on 2026-12-05 (116 g of powder, 31 g of yogurt)", () => {
      const got = meal([
        ["pancakes-whole-wheat-homemade", 70],
        [powder, 116],
        ["almond-butter", 16],
        ["flaxseed", 5],
        ["applesauce-unsweetened", 31],
        ["walnuts", 29],
        ["blueberries-frozen", 58],
        ["yogurt-whole-plain", 31],
      ]);
      expect(rules(got)).toEqual(expect.arrayContaining(["powder", "ratio"]));
    });
  });

  it("bounds a vegetable swapped into a row by its own range (2026-12-05, broccoli for zucchini)", () => {
    // The user's pinto beans and rice: zucchini (400-1200 g) swapped for 200 g steamed broccoli,
    // onion for carrots. The broccoli took the zucchini row's 400-1200 g.
    const pinto = template("pinto-beans-rice");
    const row = (id: string) => pinto.items.findIndex((i) => i.ingredient === id);
    const lunch: Meal = {
      template: pinto.id,
      name: pinto.name,
      items: [
        { ingredient: "pinto-beans-cooked", grams: 70, templateRow: row("pinto-beans-cooked") },
        { ingredient: "brown-rice-cooked", grams: 18, templateRow: row("brown-rice-cooked") },
        { ingredient: "seitan-homemade", grams: 319, templateRow: row("seitan-homemade") },
        { ingredient: "broccoli-boiled", grams: 200, templateRow: row("zucchini") },
        { ingredient: "olive-oil-ev", grams: 13, templateRow: row("olive-oil-ev") },
        { ingredient: "carrot", grams: 100, templateRow: row("onion-yellow") },
      ],
    };
    const { problems } = plausible(lunch, MEALS, TABLE);
    expect(problems.map((p) => p.detail)).not.toContainEqual(
      expect.stringContaining("Broccoli, steamed 200 g"),
    );
    expect(rowSpec(lunch.items[3]!, pinto, TABLE).bounds).toMatchObject({ min: 50, max: 200 });
    expect(rules(withGrams(lunch, "broccoli-boiled", 250))).toContain("row");
  });

  it("checks a meal's share of the day's kcal only when given the day", () => {
    const kcal = 983;
    expect(rules(plate)).not.toContain("kcal");
    expect(rules(plate, kcal / 0.5)).not.toContain("kcal");
    expect(rules(plate, kcal / 0.3)).toContain("kcal");
    expect(rules(plate, kcal / 0.7)).toContain("kcal");
  });
});
