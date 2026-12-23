import { describe, expect, it } from "vite-plus/test";
import {
  balanceDay,
  batchedSlots,
  countOf,
  EMPTY_DAY,
  evaluateDay,
  fitItems,
  household,
  linkMeal,
  plannedGrams,
  mealIn,
  MEALS,
  owners,
  ratioRange,
  rowSpec,
  setItems,
  setLocked,
  snapDay,
  TABLE,
  TARGETS,
  unlinkMeal,
  wholeGrams,
  withTemplate,
  type Day,
} from "./index.ts";

const breakfasts = MEALS.filter((t) => t.slot === "breakfast");
const lunches = MEALS.filter((t) => t.slot === "lunch");
const template = (id: string) => MEALS.find((t) => t.id === id)!;
const pair = (b: string, l: string) =>
  balanceDay(
    withTemplate(withTemplate(EMPTY_DAY, "breakfast", template(b)), "lunch", template(l)),
    MEALS,
    TABLE,
  );
const passing = (day: Day) =>
  evaluateDay(day, MEALS, TABLE)
    .checks.filter((c) => c.pass)
    .map((c) => c.id);
const snap = (day: Day) => snapDay(day, MEALS, TABLE);

/**
 * Rows of the day's unlocked meals that may move (not seasonings) and sit off
 * any portion step, but for one at a bound or at the edge of its meal's ratio
 * band (rice that no step keeps at 1/4 to 1/3 of the beans).
 */
function offStep(day: Day): string[] {
  return owners(day)
    .filter((p) => !p.meal.locked)
    .flatMap(({ meal }) => {
      const t = template(meal.template);
      return fitItems(meal, t, TABLE).flatMap((item, i) => {
        const row = meal.items[i]!;
        if (item.min === item.max || rowSpec(row, t, TABLE).role === "flavour") return [];
        const onStep = household(row, TABLE) !== null || row.grams % 10 === 0;
        const band = ratioRange(meal.items, i, TABLE);
        const edges = [item.min, item.max, Math.ceil(band.min), Math.floor(band.max)];
        const atEdge = edges.some((g) => row.grams === Math.round(g));
        return onStep || atEdge ? [] : [`${meal.slot}: ${row.ingredient} ${row.grams} g`];
      });
    });
}

describe("household amounts", () => {
  it("names grams on a unit's step, else nothing", () => {
    const at = (ingredient: string, grams: number) => household({ ingredient, grams }, TABLE);
    expect(at("soy-milk-unsweetened", 304)).toEqual({ amount: 1.25, unit: "cup" });
    expect(at("vegan-protein-vanilla", 53)).toEqual({ amount: 1.5, unit: "serving" });
    expect(at("egg", 150)).toEqual({ amount: 3, unit: "egg" });
    expect(at("walnuts", 29)).toEqual({ amount: 0.25, unit: "cup" });
    expect(at("olive-oil-ev", 20)).toEqual({ amount: 1.5, unit: "tbsp" });
    expect(at("olive-oil-ev", 23)).toBeNull();
    expect(at("brown-rice-cooked", 126)).toEqual({ amount: 0.625, unit: "cup" });
    expect(at("brown-rice-cooked", 75)).toBeNull();
    expect(at("broccoli-boiled", 300)).toBeNull();
    expect(at("tortilla-flour-vista-hermosa", 81)).toEqual({ amount: 1, unit: "tortilla" });
    expect(at("tortilla-flour-vista-hermosa", 162)).toEqual({ amount: 2, unit: "tortilla" });
  });
});

describe("a food that comes whole", () => {
  const TORTILLA = "tortilla-flour-vista-hermosa";

  it("is the label per 100 g", () => {
    const tortilla = TABLE.get(TORTILLA)!;
    // Label, 1 tortilla (81 g): 270 kcal, 13 g protein, 34 g carbs, 10 g fat, 2 g fiber.
    const perTortilla = (n: number) => (n * 81) / 100;
    expect(perTortilla(tortilla.per100g.kcal)).toBeCloseTo(270, 1);
    expect(perTortilla(tortilla.per100g.protein)).toBeCloseTo(13, 1);
    expect(perTortilla(tortilla.per100g.carbs)).toBeCloseTo(34, 1);
    expect(perTortilla(tortilla.per100g.fat)).toBeCloseTo(10, 1);
    expect(perTortilla(tortilla.per100g.fiber)).toBeCloseTo(2, 1);
  });

  it("is counted in whole tortillas, 1 to 4 a meal, never a part of one", () => {
    expect(countOf(TABLE.get(TORTILLA)!)).toEqual({
      unit: "tortilla",
      per: 81,
      min: 1,
      max: 4,
      planned: 4,
    });
    expect(countOf(TABLE.get("brown-rice-cooked")!)).toBeUndefined();
    expect(household({ ingredient: TORTILLA, grams: 243 }, TABLE)).toEqual({
      amount: 3,
      unit: "tortilla",
    });
    expect(household({ ingredient: TORTILLA, grams: 41 }, TABLE)).toBeNull();
    const added = rowSpec({ ingredient: TORTILLA, grams: 162 }, undefined, TABLE);
    expect(added.role).toBe("grain");
    expect(added.bounds).toBeUndefined();
  });

  it("keeps the user's count through a re-fit and snapping, the other rows fit around it", () => {
    const day = pair("scrambled-eggs", "black-beans-rice");
    const lunch = mealIn(day, "lunch")!;
    const two = setItems(day, "lunch", [...lunch.items, { ingredient: TORTILLA, grams: 162 }]);
    const fitted = snap(balanceDay(two, MEALS, TABLE)).day;
    const row = mealIn(fitted, "lunch")!.items.find((p) => p.ingredient === TORTILLA);
    expect(row?.grams).toBe(162);
    expect(mealIn(fitted, "lunch")!.items).not.toEqual(mealIn(two, "lunch")!.items);
  });

  it("counts eggs whole, 50 g each: the user picks 1 to 6, the planner at most 3 (2026-12-06)", () => {
    // User: "start with 3 but let the user select how many similar to the tortillas."
    const count = countOf(TABLE.get("egg")!)!;
    expect(count).toEqual({
      unit: "egg",
      per: 50,
      min: 1,
      max: 6,
      planned: TARGETS.maxEggsPerMeal,
    });
    expect(count.planned).toBe(3);
    for (const [grams, eggs] of [
      [20, 1],
      [120, 2],
      [140, 3],
      [260, 5],
      [400, 6],
    ] as const)
      expect(wholeGrams(count, grams), `${grams} g`).toBe(eggs * 50);
    for (const [grams, eggs] of [
      [120, 2],
      [400, 3],
    ] as const)
      expect(plannedGrams(count, grams), `planned ${grams} g`).toBe(eggs * 50);
    // Every meal on the list starts with 3 eggs.
    for (const t of MEALS)
      for (const i of t.items) if (i.ingredient === "egg") expect(i.grams, t.id).toBe(150);
    expect(household({ ingredient: "egg", grams: 100 }, TABLE)).toEqual({ amount: 2, unit: "egg" });
    // Every egg is counted the same way, so the egg check and the stepper agree.
    for (const ing of TABLE.values())
      if (ing.tags?.includes("egg")) expect(countOf(ing)?.unit, ing.id).toBe("egg");
  });

  it("keeps the user's egg count through a re-fit and snapping, the other rows fit around it", () => {
    const day = pair("scrambled-eggs", "black-beans-rice");
    const breakfast = mealIn(day, "breakfast")!;
    for (const eggs of [1, 2]) {
      const fewer = setItems(
        day,
        "breakfast",
        breakfast.items.map((p) => (p.ingredient === "egg" ? { ...p, grams: eggs * 50 } : p)),
      );
      const fitted = snap(balanceDay(fewer, MEALS, TABLE)).day;
      const egg = mealIn(fitted, "breakfast")!.items.find((p) => p.ingredient === "egg");
      expect(egg?.grams, `${eggs} eggs`).toBe(eggs * 50);
      expect(mealIn(fitted, "breakfast")!.items).not.toEqual(mealIn(fewer, "breakfast")!.items);
    }
  });
});

describe("snapping a day to household portions", () => {
  /** Snaps each day, checks what must hold, and counts the days that snapped. */
  function sweep(days: { day: Day; where: string }[]): number {
    let snapped = 0;
    for (const { day, where } of days) {
      const result = snap(day);
      expect(passing(result.day), where).toEqual(expect.arrayContaining(passing(day)));
      if (!result.snapped) {
        expect(result.day, where).toBe(day);
        continue;
      }
      snapped++;
      // Every movable row on a portion step, but the one that closes the gap.
      expect(offStep(result.day).length, where).toBeLessThanOrEqual(1);
      expect(mealIn(result.day, "extra"), where).toBe(
        mealIn(day, "extra") && mealIn(result.day, "breakfast"),
      );
    }
    return snapped;
  }
  const pairs = breakfasts.flatMap((b) => lunches.map((l) => ({ b: b.id, l: l.id })));

  it("keeps every check the fitted day passes, for every pair, and snaps nearly all of them", () => {
    const snapped = sweep(pairs.map(({ b, l }) => ({ day: pair(b, l), where: `${b} + ${l}` })));
    // 2026-11-30: 224 of 231 pairs snap; the other 7 keep their fitted grams.
    // 2026-12-01, seitan weighed (less dense, so bigger rows near the plate cap): 222;
    // with 1/8 cup steps and oil in 1/2 tbsp: 229; rice at 1/4 to 1/3 of the beans: 229;
    // 2026-12-05, the pancake breakfast of homemade pancakes instead of their batter: 230;
    // protein powder at most 2 scoops and at most a fifth of its liquid or a quarter of its
    // yogurt (overnight oats + sushi, pancakes + black beans or haystacks keep fitted grams): 227.
    // 2026-12-06, steamed broccoli at most 200 g and chia in the pancake breakfast: 226;
    // a second vegetable in the four lunches broccoli was the only one of: 228; the pancake
    // batch weighed (796 g, less dense than the 725 g estimate): 227.
    expect(snapped).toBeGreaterThanOrEqual(227);
  });

  it("snaps a meal eaten twice once, for both copies, when one closing row can make up for it", () => {
    const days = pairs.map(({ b, l }) => ({
      day: balanceDay(linkMeal(pair(b, l), "extra", "breakfast"), MEALS, TABLE),
      where: `${b} twice + ${l}`,
    }));
    // 2026-11-30: 157 of 231; each step of a meal eaten twice counts twice (two shakes: never).
    // 2026-12-01, seitan weighed: 152; with 1/8 cup steps and oil in 1/2 tbsp: 177;
    // overnight oats as a normal bowl (the user's call): 172; rice at 1/4 to 1/3 of the
    // beans, steamed broccoli and a half apple allowed with scrambled eggs: 178.
    expect(sweep(days)).toBeGreaterThanOrEqual(178);
  });

  it("keeps a lunch eaten twice (one batch) in exact grams and still snaps the rest of the day", () => {
    let snapped = 0;
    for (const { b, l } of pairs) {
      const day = balanceDay(linkMeal(pair(b, l), "extra", "lunch"), MEALS, TABLE);
      const where = `${b} + ${l} twice`;
      const result = snap(day);
      expect(passing(result.day), where).toEqual(expect.arrayContaining(passing(day)));
      expect(mealIn(result.day, "lunch"), where).toEqual(mealIn(day, "lunch"));
      if (!result.snapped) continue;
      snapped++;
      const breakfast = offStep(result.day).filter((row) => row.startsWith("breakfast"));
      expect(breakfast.length, where).toBeLessThanOrEqual(1);
    }
    // 2026-12-01: 176 of 231 (107 when the lunch was snapped too); the breakfast closes alone.
    // With 1/8 cup steps and oil in 1/2 tbsp: 198; overnight oats as a normal bowl and
    // noodle soup with at least 60 g noodles (the user's calls): 192; rice at 1/4 to 1/3
    // of the beans and steamed broccoli: 205. 2026-12-05, protein powder at most 2 scoops in a
    // shake or yogurt (the pancake breakfast with soy milk and tofu): 198. 2026-12-06, steamed
    // broccoli at most 200 g and chia in the pancake breakfast: 201; a second vegetable in the
    // four lunches broccoli was the only one of: 198 (the user accepted it); the pancake batch
    // weighed (796 g): 197. 2026-12-22, the day capped at 1770 kcal (a 20 kcal range, was 50):
    // 182.
    expect(snapped).toBeGreaterThanOrEqual(182);
    const unlinked = unlinkMeal(
      balanceDay(linkMeal(pair("overnight-oats", "haystacks"), "extra", "lunch"), MEALS, TABLE),
      "extra",
    );
    const result = snap(unlinked);
    for (const slot of ["lunch", "extra"] as const)
      expect(mealIn(result.day, slot)).toEqual(mealIn(unlinked, slot));
  });

  it("names the slots eating a lunch cooked as one batch: a lunch eaten twice, linked or not", () => {
    const day = pair("overnight-oats", "haystacks");
    const lunchTwice = linkMeal(day, "extra", "lunch");
    expect(batchedSlots(day, MEALS)).toEqual([]);
    expect(batchedSlots(lunchTwice, MEALS)).toEqual(["lunch", "extra"]);
    expect(batchedSlots(unlinkMeal(lunchTwice, "extra"), MEALS)).toEqual(["lunch", "extra"]);
    expect(batchedSlots(linkMeal(day, "extra", "breakfast"), MEALS)).toEqual([]);
  });

  it("leaves locked meals, eggs and walnuts as they are", () => {
    const day = setLocked(pair("scrambled-eggs", "haystacks"), "lunch", true);
    const result = snap(day);
    expect(mealIn(result.day, "lunch")).toEqual(mealIn(day, "lunch"));
    const grams = (d: Day, id: string) =>
      mealIn(d, "breakfast")!.items.find((p) => p.ingredient === id)?.grams;
    for (const id of ["egg", "walnuts"]) expect(grams(result.day, id)).toBe(grams(day, id));
    expect(snap(setLocked(day, "breakfast", true))).toEqual({
      day: setLocked(day, "breakfast", true),
      snapped: true,
    });
  });
});
