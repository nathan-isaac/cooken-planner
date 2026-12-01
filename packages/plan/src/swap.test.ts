import { describe, expect, it } from "vite-plus/test";
import {
  balanceDay,
  chooseMeal,
  EMPTY_DAY,
  evaluateDay,
  macroGroup,
  matchSwap,
  MEALS,
  NO_LOCKS,
  swapInDay,
  swapSuggestions,
  TABLE,
  type DayPlan,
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
    expect(per("honey").fat).toBe(0);
    const m = match({ ingredient: "olive-oil-ev", grams: 10 }, "honey");
    expect(Math.abs(m.kcalChange)).toBeLessThan(per("honey").kcal / 100);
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

  it("after hand edits or on a locked meal, only that row changes, in place, at the matched amount", () => {
    const matched = match(day.lunch!.items[quinoa]!, "brown-rice-cooked").grams;
    for (const result of [swap(NO_LOCKS, false), swap({ breakfast: false, lunch: true })]) {
      expect(result.refitted).toBe(false);
      const items = result.plan.lunch!.items;
      expect(items).toHaveLength(day.lunch!.items.length);
      items.forEach((p, i) =>
        expect(p).toEqual(
          i === quinoa
            ? { ...day.lunch!.items[i], ingredient: "brown-rice-cooked", grams: matched }
            : day.lunch!.items[i],
        ),
      );
      expect(result.plan.breakfast).toEqual(day.breakfast);
    }
  });
});

describe("re-fitting after swaps and adds", () => {
  const LIQUIDS = ["soy-milk-unsweetened", "milk-whole", "whey-liquid"];
  /** Small seeded generator (mulberry32), so a failing sequence can be replayed. */
  const random = (seed: number) => () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const pick = <T>(r: () => number, list: readonly T[]) => list[Math.floor(r() * list.length)]!;
  const liquid = (plan: DayPlan) =>
    plan
      .breakfast!.items.filter((p) => LIQUIDS.includes(p.ingredient))
      .reduce((g, p) => g + p.grams, 0);
  const refit = (plan: DayPlan) => balanceDay(plan, NO_LOCKS, MEALS, TABLE);
  const shake = chooseMeal(
    "breakfast",
    MEALS.find((t) => t.id === "protein-shake")!,
    EMPTY_DAY,
    NO_LOCKS,
    MEALS,
    TABLE,
  );

  /** Swap a random row (a liquid only for another liquid) or add a random ingredient, then re-fit. */
  function step(plan: DayPlan, r: () => number): DayPlan {
    const items = plan.breakfast!.items;
    if (r() < 0.3) {
      const added = pick(r, [...TABLE.keys()]);
      const breakfast = { ...plan.breakfast!, items: [...items, { ingredient: added, grams: 50 }] };
      return refit({ ...plan, breakfast });
    }
    const index = Math.floor(r() * items.length);
    const row = items[index]!;
    const to = LIQUIDS.includes(row.ingredient)
      ? pick(
          r,
          LIQUIDS.filter((id) => id !== row.ingredient),
        )
      : swapSuggestions(row, TABLE)[0]?.ingredient.id;
    if (!to) return plan;
    return swapInDay(plan, NO_LOCKS, true, "breakfast", index, to, MEALS, TABLE).plan;
  }

  it("keeps the shake's liquid at 240 g or more through random swaps, adds and 10 re-fits", () => {
    for (let seed = 1; seed <= 40; seed++) {
      const r = random(seed);
      let plan = shake;
      for (let i = 0; i < 6; i++) {
        plan = step(plan, r);
        expect(liquid(plan), `seed ${seed}, step ${i}`).toBeGreaterThanOrEqual(240);
      }
      for (let i = 0; i < 10; i++) plan = refit(plan);
      expect(liquid(plan), `seed ${seed}, after re-fits`).toBeGreaterThanOrEqual(240);
      expect(refit(plan), `seed ${seed}: re-fitting again changes nothing`).toEqual(plan);
    }
  });
});
