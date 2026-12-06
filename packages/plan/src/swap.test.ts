import { describe, expect, it } from "vite-plus/test";
import {
  balanceDay,
  chooseMeal,
  EMPTY_DAY,
  evaluateDay,
  matchSwap,
  mealFromTemplate,
  MEALS,
  mealIn,
  plausible,
  roleOf,
  rowSpec,
  swapInDay,
  swapSuggestions,
  TABLE,
  setItems,
  setLocked,
  type Day,
  type Meal,
} from "./index.ts";

const per = (id: string) => TABLE.get(id)!.per100g;
const template = (id: string) => MEALS.find((t) => t.id === id)!;
/** A meal from the list with one row at the given grams, and that row's index. */
function row(meal: string, ingredient: string, grams?: number): [Meal, number] {
  const m = mealFromTemplate(template(meal));
  const index = m.items.findIndex((p) => p.ingredient === ingredient);
  if (grams !== undefined) m.items[index] = { ...m.items[index]!, grams };
  return [m, index];
}
const match = ([meal, index]: [Meal, number], to: string) =>
  matchSwap(meal, index, TABLE.get(to)!, MEALS, TABLE);

describe("matching a swapped ingredient", () => {
  it("takes at most 3 eggs for a row swapped to eggs (the planner's limit; the user may pick 6)", () => {
    const m = match(row("protein-shake", "vegan-protein-vanilla", 70), "egg");
    expect(m.grams % 50).toBe(0);
    expect(m.grams).toBe(150);
  });

  it("takes whole tortillas for a row swapped to tortillas, the count nearest the carbs", () => {
    for (const grams of [60, 130, 400]) {
      const m = match(
        row("black-beans-rice", "brown-rice-cooked", grams),
        "tortilla-flour-vista-hermosa",
      );
      expect(m.grams % 81, `${grams} g rice`).toBe(0);
      expect(m.grams).toBeGreaterThanOrEqual(81);
      expect(m.grams).toBeLessThanOrEqual(324);
    }
    const carbs = (id: string, g: number) => (per(id).carbs * g) / 100;
    const two = match(
      row("black-beans-rice", "brown-rice-cooked", 250),
      "tortilla-flour-vista-hermosa",
    );
    expect(two.grams / 81).toBe(
      Math.round(carbs("brown-rice-cooked", 250) / carbs("tortilla-flour-vista-hermosa", 81)),
    );
  });

  it("keeps the carbs of a carb row (quinoa for brown rice)", () => {
    const m = match(row("fried-eggs-quinoa", "quinoa-cooked", 100), "brown-rice-cooked");
    const carbs = (id: string, g: number) => (per(id).carbs * g) / 100;
    expect(carbs("brown-rice-cooked", m.grams)).toBeCloseTo(carbs("quinoa-cooked", 100), 0);
    expect(m.kcalChange).toBeCloseTo(
      (per("brown-rice-cooked").kcal * m.grams) / 100 - (per("quinoa-cooked").kcal * 100) / 100,
    );
  });

  it("keeps the protein of a protein row and the fat of a fat row", () => {
    const chicken = match(row("baked-chicken-breast", "chicken-breast-roasted"), "seitan-homemade");
    expect((per("seitan-homemade").protein * chicken.grams) / 100).toBeCloseTo(
      (per("chicken-breast-roasted").protein * 150) / 100,
      0,
    );
    const nuts = match(row("protein-shake", "walnuts"), "almonds");
    expect((per("almonds").fat * nuts.grams) / 100).toBeCloseTo((per("walnuts").fat * 29) / 100, 0);
  });

  it("keeps the grams of a liquid (liquid for liquid at the same volume) and of a seasoning", () => {
    expect(match(row("protein-shake", "soy-milk-unsweetened"), "whey-liquid").grams).toBe(300);
    expect(match(row("protein-shake", "cinnamon"), "basil").grams).toBe(1);
  });

  it("keeps rice at 1/4 to 1/3 of the beans in a meal with beans (quinoa for rice by halibut and chickpeas)", () => {
    const [meal, index] = row("halibut-garlic-dill", "quinoa-cooked", 100);
    const beans = meal.items.find((p) => p.ingredient === "chickpeas-cooked")!.grams;
    expect(match([meal, index], "brown-rice-cooked").grams).toBe(Math.floor(beans / 3));
    expect(match(row("halibut-garlic-dill", "quinoa-cooked", 20), "white-rice-cooked").grams).toBe(
      Math.ceil(beans / 4),
    );
  });

  it("matches kcal when the row's macro is only a trace in the new ingredient", () => {
    const broth = match(row("halibut-garlic-dill", "quinoa-cooked", 56), "bone-broth-beef");
    expect(Math.abs(broth.kcalChange)).toBeLessThan(per("bone-broth-beef").kcal / 100);
  });

  it("matches kcal when the new ingredient has none of the row's macro", () => {
    expect(per("honey").fat).toBe(0);
    const m = match(row("halibut-garlic-dill", "olive-oil-ev", 10), "honey");
    expect(Math.abs(m.kcalChange)).toBeLessThan(per("honey").kcal / 100);
  });

  it("stays within the bounds the row would have, and is never 0 g", () => {
    for (const t of MEALS) {
      const meal = mealFromTemplate(t);
      meal.items.forEach((p, index) => {
        for (const to of TABLE.values()) {
          const { grams } = matchSwap(meal, index, to, MEALS, TABLE);
          const { bounds } = rowSpec({ ...p, ingredient: to.id }, t, TABLE);
          const where = `${t.id} row ${index} -> ${to.id}`;
          expect(grams, where).toBeGreaterThanOrEqual(Math.max(1, bounds?.min ?? 1));
          expect(grams, where).toBeLessThanOrEqual(bounds?.max ?? Infinity);
        }
      });
    }
  });

  it("gives an ingredient that cannot do the row's job its own role's bounds", () => {
    const shake = row("protein-shake", "soy-milk-unsweetened");
    const oil = match(shake, "olive-oil-ev");
    const { role, bounds } = rowSpec({ ingredient: "olive-oil-ev", grams: 0 }, undefined, TABLE);
    expect(role).toBe("fat");
    expect(oil.grams).toBeGreaterThanOrEqual(bounds!.min);
    expect(oil.grams).toBeLessThanOrEqual(bounds!.max);
  });
});

describe("swap suggestions", () => {
  it("offer what can do the row's job: same kind of food first, then closest in amount", () => {
    const [meal, index] = row("halibut-garlic-dill", "quinoa-cooked", 100);
    const list = swapSuggestions(meal, index, MEALS, TABLE);
    expect(list.length).toBeGreaterThan(0);
    expect(list.every((s) => roleOf(s.ingredient) === "grain")).toBe(true);
    expect(list.some((s) => meal.items.some((p) => p.ingredient === s.ingredient.id))).toBe(false);
    const grains = list.filter((s) => s.ingredient.group === "grain");
    expect(list.slice(0, grains.length)).toEqual(grains);
    const gaps = grains.map((s) => Math.abs(Math.log(s.grams / 100)));
    expect(gaps).toEqual([...gaps].sort((a, b) => a - b));
    expect(list.map((s) => s.ingredient.id)).toContain("brown-rice-cooked");
  });

  it("offer a shake's liquid only liquids, at the same grams", () => {
    const [meal, index] = row("protein-shake", "soy-milk-unsweetened");
    const list = swapSuggestions(meal, index, MEALS, TABLE);
    expect(list.map((s) => s.ingredient.id)).toContain("whey-liquid");
    for (const s of list) {
      expect(roleOf(s.ingredient)).toBe("liquid");
      expect(s.grams).toBe(300);
    }
  });

  it("leave out what the row's limits would cut short of its job (fish for a shake's protein powder)", () => {
    // 2026-12-05: in a planned shake, halibut, chicken or seitan for the pea protein stopped at
    // the row's cap, under half its protein, and the re-fitted shake could no longer be realistic.
    const shake = chooseMeal("breakfast", template("protein-shake"), EMPTY_DAY, MEALS, TABLE);
    const berries = mealIn(shake, "breakfast")!.items.findIndex(
      (p) => p.ingredient === "blueberries-frozen",
    );
    const day = swapInDay(shake, true, "breakfast", berries, "dates-deglet-noor", MEALS, TABLE).day;
    const meal = mealIn(day, "breakfast")!;
    const index = meal.items.findIndex((p) => p.ingredient === "vegan-protein-vanilla");
    const protein = (id: string, grams: number) => (per(id).protein * grams) / 100;
    const own = protein("vegan-protein-vanilla", meal.items[index]!.grams);
    for (const s of swapSuggestions(meal, index, MEALS, TABLE))
      expect(protein(s.ingredient.id, s.grams), s.ingredient.id).toBeGreaterThanOrEqual(own * 0.98);
  });

  it("never offer a part of the user's recipes that is not eaten as it is", () => {
    const parts = ["vital-wheat-gluten", "chicken-style-seasoning", "water"];
    for (const t of MEALS) {
      const meal = mealFromTemplate(t);
      meal.items.forEach((_, index) => {
        const ids = swapSuggestions(meal, index, MEALS, TABLE, Infinity).map(
          (s) => s.ingredient.id,
        );
        for (const id of parts) expect(ids, `${t.id} row ${index}`).not.toContain(id);
      });
    }
  });

  it("leave out what would break a realism rule the meal passes now", () => {
    const [meal, index] = row("protein-shake", "vegan-protein-vanilla");
    expect(plausible(meal, MEALS, TABLE).pass).toBe(true);
    const list = swapSuggestions(meal, index, MEALS, TABLE, Infinity);
    expect(list.length).toBeGreaterThan(0);
    for (const s of list) {
      const items = meal.items.map((p, i) =>
        i === index ? { ...p, ingredient: s.ingredient.id, grams: s.grams } : p,
      );
      expect(plausible({ ...meal, items }, MEALS, TABLE).pass, s.ingredient.id).toBe(true);
    }
    // Yogurt can do the protein's job, but within its own range (at least 100 g) the shake is no
    // longer half liquid.
    const yogurt = match([meal, index], "yogurt-whole-plain");
    const items = meal.items.map((p, i) =>
      i === index ? { ...p, ingredient: "yogurt-whole-plain", grams: yogurt.grams } : p,
    );
    expect(plausible({ ...meal, items }, MEALS, TABLE).problems.map((p) => p.rule)).toContain(
      "liquid",
    );
    expect(list.map((s) => s.ingredient.id)).not.toContain("yogurt-whole-plain");
  });
});

describe("every suggested swap", () => {
  it("keeps each meal of a planned day realistic", () => {
    for (const t of MEALS) {
      const day = chooseMeal(t.slot, t, EMPTY_DAY, MEALS, TABLE);
      for (const slot of ["breakfast", "lunch"] as const) {
        const meal = mealIn(day, slot)!;
        expect(plausible(meal, MEALS, TABLE).pass, `${t.id}: ${slot}`).toBe(true);
        meal.items.forEach((p, index) => {
          for (const s of swapSuggestions(meal, index, MEALS, TABLE)) {
            const swapped = swapInDay(day, false, slot, index, s.ingredient.id, MEALS, TABLE);
            const where = `${t.id}: ${slot} ${p.ingredient} -> ${s.ingredient.id}`;
            expect(plausible(mealIn(swapped.day, slot)!, MEALS, TABLE).problems, where).toEqual([]);
          }
        });
      }
    }
  });
});

describe("swapping a row in a planned day", () => {
  const day = chooseMeal(
    "lunch",
    MEALS.find((t) => t.id === "halibut-garlic-dill")!,
    EMPTY_DAY,
    MEALS,
    TABLE,
  );
  const lunch = mealIn(day, "lunch")!;
  const quinoa = lunch.items.findIndex((p) => p.ingredient === "quinoa-cooked");
  const swap = (from = day, fitted = true) =>
    swapInDay(from, fitted, "lunch", quinoa, "brown-rice-cooked", MEALS, TABLE);

  it("re-fits the day when the meal is unlocked and the day was auto-fitted", () => {
    const result = swap();
    expect(result.refitted).toBe(true);
    expect(mealIn(result.day, "lunch")!.items[quinoa]!.ingredient).toBe("brown-rice-cooked");
    expect(evaluateDay(result.day, MEALS, TABLE).checks.filter((c) => !c.pass)).toEqual([]);
  });

  it("after hand edits or on a locked meal, only that row changes, in place, at the matched amount", () => {
    const matched = match([lunch, quinoa], "brown-rice-cooked").grams;
    for (const result of [swap(day, false), swap(setLocked(day, "lunch", true))]) {
      expect(result.refitted).toBe(false);
      const items = mealIn(result.day, "lunch")!.items;
      expect(items).toHaveLength(lunch.items.length);
      items.forEach((p, i) =>
        expect(p).toEqual(
          i === quinoa
            ? { ...lunch.items[i], ingredient: "brown-rice-cooked", grams: matched }
            : lunch.items[i],
        ),
      );
      expect(mealIn(result.day, "breakfast")).toEqual(mealIn(day, "breakfast"));
    }
  });

  it("keeps the user's egg count when another row of the meal is swapped and the day re-fitted", () => {
    const eggs = chooseMeal(
      "breakfast",
      MEALS.find((t) => t.id === "scrambled-eggs")!,
      EMPTY_DAY,
      MEALS,
      TABLE,
    );
    const items = mealIn(eggs, "breakfast")!.items;
    const two = setItems(
      eggs,
      "breakfast",
      items.map((p) => (p.ingredient === "egg" ? { ...p, grams: 100 } : p)),
    );
    const apple = items.findIndex((p) => p.ingredient === "apple");
    const result = swapInDay(two, true, "breakfast", apple, "banana", MEALS, TABLE);
    expect(result.refitted).toBe(true);
    const after = mealIn(result.day, "breakfast")!.items;
    expect(after[apple]!.ingredient).toBe("banana");
    expect(after.find((p) => p.ingredient === "egg")?.grams).toBe(100);
  });
});

describe("re-fitting after swaps and adds", () => {
  /** Small seeded generator (mulberry32), so a failing sequence can be replayed. */
  const random = (seed: number) => () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const pick = <T>(r: () => number, list: readonly T[]) => list[Math.floor(r() * list.length)]!;
  const breakfast = (day: Day) => mealIn(day, "breakfast")!;
  const liquid = (day: Day) =>
    breakfast(day)
      .items.filter((p) => roleOf(TABLE.get(p.ingredient)!) === "liquid")
      .reduce((g, p) => g + p.grams, 0);
  const refit = (day: Day) => balanceDay(day, MEALS, TABLE);
  const shake = chooseMeal(
    "breakfast",
    MEALS.find((t) => t.id === "protein-shake")!,
    EMPTY_DAY,
    MEALS,
    TABLE,
  );

  /** Swap a random row for one of its suggestions, or add a random ingredient and re-fit. */
  function step(day: Day, r: () => number): Day {
    const items = breakfast(day).items;
    if (r() < 0.3) {
      const added = pick(r, [...TABLE.keys()]);
      return refit(setItems(day, "breakfast", [...items, { ingredient: added, grams: 50 }]));
    }
    const index = Math.floor(r() * items.length);
    const options = swapSuggestions(breakfast(day), index, MEALS, TABLE);
    if (options.length === 0) return day;
    const to = pick(r, options).ingredient.id;
    return swapInDay(day, true, "breakfast", index, to, MEALS, TABLE).day;
  }

  it("keeps a swapped and re-fitted shake realistic", () => {
    for (let seed = 1; seed <= 40; seed++) {
      const r = random(seed);
      let plan = shake;
      for (let i = 0; i < 6; i++) {
        const index = Math.floor(r() * breakfast(plan).items.length);
        const options = swapSuggestions(breakfast(plan), index, MEALS, TABLE);
        if (options.length === 0) continue;
        const to = pick(r, options).ingredient.id;
        plan = swapInDay(plan, true, "breakfast", index, to, MEALS, TABLE).day;
        const { problems } = plausible(breakfast(plan), MEALS, TABLE);
        expect(problems, `seed ${seed}, step ${i}`).toEqual([]);
      }
    }
  });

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
