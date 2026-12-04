import { describe, expect, it } from "vite-plus/test";
import {
  chooseMeal,
  EMPTY_DAY,
  evaluateDay,
  macroGroup,
  mealIn,
  MEALS,
  fixDay,
  setItems,
  setLocked,
  TABLE,
  TARGETS,
  type Day,
  type MealRow,
  type Slot,
} from "./index.ts";

const meal = (id: string) => MEALS.find((t) => t.id === id)!;
const planned = chooseMeal(
  "lunch",
  meal("black-beans-rice"),
  chooseMeal("breakfast", meal("scrambled-eggs"), EMPTY_DAY, MEALS, TABLE),
  MEALS,
  TABLE,
);
const at = (day: Day, slot: Slot) => mealIn(day, slot)!;
const edit = (day: Day, slot: Slot, f: (items: MealRow[]) => MealRow[]) =>
  setItems(day, slot, f(at(day, slot).items));
const grams = (day: Day, slot: Slot, id: string) =>
  at(day, slot).items.find((p) => p.ingredient === id)?.grams;
const onTarget = (day: Day) =>
  evaluateDay(day, MEALS, TABLE)
    .checks.filter((c) => c.id === "kcal" || c.id === "macros")
    .every((c) => c.pass);
const lock = (day: Day, ...slots: Slot[]) => slots.reduce((d, s) => setLocked(d, s, true), day);
const suggest = (day: Day) => fixDay(day, MEALS, TABLE)?.suggestions ?? [];

describe("the gap to the day's targets", () => {
  it("gives the kcal to the range and the grams of each macro to its share at the nearest edge", () => {
    const short = edit(planned, "lunch", (items) =>
      items.filter((p) => p.ingredient !== "seitan-homemade"),
    );
    const long = edit(planned, "lunch", (items) =>
      items.map((p) => (p.ingredient === "olive-oil-ev" ? { ...p, grams: p.grams + 40 } : p)),
    );
    for (const [day, edge] of [
      [short, TARGETS.kcal.min],
      [long, TARGETS.kcal.max],
    ] as const) {
      const { totals } = evaluateDay(day, MEALS, TABLE);
      const { gap } = fixDay(day, MEALS, TABLE)!;
      expect(gap.kcal).toEqual({ value: totals.kcal, delta: edge - totals.kcal, off: true });
      const protein = gap.macros.find((m) => m.macro === "protein")!;
      // 30% of the edge's kcal at 4 kcal/g.
      expect(protein.target).toBeCloseTo((0.3 * edge) / 4);
      expect(protein.delta).toBeCloseTo(protein.target - totals.protein);
    }
  });
});

describe("what to change", () => {
  it("suggests nothing when the day is on target", () => {
    expect(onTarget(planned)).toBe(true);
    expect(fixDay(planned, MEALS, TABLE)).toBeNull();
  });

  it("adjusts a row's grams, with the smallest change that gets back on target first", () => {
    const oily = edit(planned, "lunch", (items) =>
      items.map((p) => (p.ingredient === "olive-oil-ev" ? { ...p, grams: p.grams + 15 } : p)),
    );
    expect(onTarget(oily)).toBe(false);
    const [first, ...rest] = suggest(oily);
    expect(first!.fixes).toBe(true);
    expect(onTarget(first!.day)).toBe(true);
    for (const s of rest.filter((r) => r.fixes)) expect(s.size).toBeGreaterThanOrEqual(first!.size);
    const oil = suggest(oily).find(
      (s) => s.fix.kind === "adjust" && s.fix.ingredient === "olive-oil-ev",
    );
    expect(oil?.fixes).toBe(true);
    expect(grams(oil!.day, "lunch", "olive-oil-ev")).toBeLessThan(
      grams(oily, "lunch", "olive-oil-ev")!,
    );
  });

  it("removes a row that pushed the day off", () => {
    const buttery = edit(planned, "breakfast", (items) => [
      ...items,
      { ingredient: "cheddar", grams: 30 },
    ]);
    const remove = suggest(buttery).find(
      (s) => s.fix.kind === "remove" && s.fix.ingredient === "cheddar",
    );
    expect(remove?.fixes).toBe(true);
    expect(remove!.day).toEqual(planned);
  });

  it("adds a food the user eats at that meal when something is missing", () => {
    const noBeans = edit(planned, "lunch", (items) =>
      items.filter((p) => p.ingredient !== "black-beans-cooked"),
    );
    const adds = suggest(noBeans).filter((s) => s.fix.kind === "add");
    expect(adds.length).toBeGreaterThan(0);
    const foods = (slot: Slot) =>
      new Set(
        MEALS.filter((t) => t.slot === slot).flatMap((t) => t.items.map((i) => i.ingredient)),
      );
    for (const s of adds) expect(foods(s.fix.slot).has(s.fix.ingredient)).toBe(true);
  });

  it("swaps a row in place for a food the user eats, at the matched amount", () => {
    const shake = chooseMeal("breakfast", meal("protein-shake"), planned, MEALS, TABLE);
    const rice = edit(shake, "lunch", (items) =>
      items.map((p) => (p.ingredient === "brown-rice-cooked" ? { ...p, grams: p.grams * 2 } : p)),
    );
    const eaten = new Set(MEALS.flatMap((t) => t.items.map((i) => i.ingredient)));
    const swaps = suggest(rice).filter((s) => s.fix.kind === "swap");
    expect(swaps.length).toBeGreaterThan(0);
    for (const { fix, day } of swaps) {
      if (fix.kind !== "swap") continue;
      expect(eaten.has(fix.replacement)).toBe(true);
      const items = at(day, fix.slot).items;
      // In the row's place: it keeps the template row, and so its bounds.
      expect(items[fix.index]).toEqual({
        ...at(rice, fix.slot).items[fix.index],
        ingredient: fix.replacement,
        grams: fix.to,
      });
      expect(items.filter((p) => p.ingredient === fix.replacement)).toHaveLength(1);
    }
  });

  it("leaves locked meals, eggs, walnuts and fixed amounts alone, and never adds recipe parts", () => {
    const oily = edit(planned, "lunch", (items) =>
      items.map((p) => (p.ingredient === "olive-oil-ev" ? { ...p, grams: p.grams + 15 } : p)),
    );
    const fixed = new Set(["egg", "walnuts", "lime-juice"]);
    for (const s of suggest(lock(oily, "breakfast"))) {
      expect(s.fix.slot).toBe("lunch");
      expect(at(s.day, "breakfast")).toEqual(at(lock(oily, "breakfast"), "breakfast"));
      expect(fixed.has(s.fix.ingredient)).toBe(false);
      expect(["vital-wheat-gluten", "chicken-style-seasoning", "water"]).not.toContain(
        s.fix.ingredient,
      );
    }
    expect(suggest(lock(oily, "breakfast", "lunch"))).toEqual([]);
  });

  it("never breaks a daily check that passes now", () => {
    const oily = edit(planned, "lunch", (items) =>
      items.map((p) => (p.ingredient === "olive-oil-ev" ? { ...p, grams: p.grams + 15 } : p)),
    );
    const passing = evaluateDay(oily, MEALS, TABLE).checks.filter(
      (c) => c.pass && c.id !== "kcal" && c.id !== "macros",
    );
    for (const s of suggest(oily)) {
      const after = evaluateDay(s.day, MEALS, TABLE).checks;
      for (const c of passing)
        expect(after.find((a) => a.id === c.id)!.pass, `${c.id} after ${s.fix.kind}`).toBe(true);
    }
  });

  it("leaves every meal it changes realistic", () => {
    const shake = chooseMeal("breakfast", meal("protein-shake"), planned, MEALS, TABLE);
    const days = [
      edit(planned, "lunch", (items) =>
        items.map((p) => (p.ingredient === "olive-oil-ev" ? { ...p, grams: p.grams + 15 } : p)),
      ),
      edit(shake, "lunch", (items) => items.filter((p) => p.ingredient !== "seitan-homemade")),
      edit(shake, "breakfast", (items) =>
        items.map((p) => (p.ingredient === "banana" ? { ...p, grams: 120 } : p)),
      ),
    ];
    for (const day of days) {
      const all = suggest(day);
      expect(all.length).toBeGreaterThan(0);
      for (const s of all)
        expect(evaluateDay(s.day, MEALS, TABLE).meals[s.fix.slot]!.realism.problems).toEqual([]);
    }
  });

  it("moves rice or beans only as far as the rice rule allows (1/4 to 1/3 of the beans)", () => {
    // A short day around a locked, smaller shake: the best single amounts of rice or beans would
    // leave the band, so they stop at its edge instead of not being suggested at all.
    const shake = chooseMeal("breakfast", meal("protein-shake"), planned, MEALS, TABLE);
    const small = edit(shake, "breakfast", (items) =>
      items.map((p) => ({ ...p, grams: Math.round(p.grams * 0.6) })),
    );
    const day = lock(small, "breakfast");
    const rice = grams(day, "lunch", "brown-rice-cooked")!;
    const beans = grams(day, "lunch", "black-beans-cooked")!;
    const to = (id: string) =>
      suggest(day).flatMap((s) =>
        s.fix.kind === "adjust" && s.fix.ingredient === id ? [s.fix.to] : [],
      );
    expect(to("brown-rice-cooked")).toEqual([Math.floor(beans / 3)]);
    expect(to("black-beans-cooked")).toEqual([rice * 4]);
  });

  it("keeps the user's egg count in every suggestion", () => {
    const two = edit(planned, "breakfast", (items) =>
      items.map((p) => (p.ingredient === "egg" ? { ...p, grams: 100 } : p)),
    );
    const off = edit(two, "lunch", (items) =>
      items.map((p) => (p.ingredient === "olive-oil-ev" ? { ...p, grams: p.grams + 15 } : p)),
    );
    const all = suggest(off);
    expect(all.length).toBeGreaterThan(0);
    for (const s of all) expect(grams(s.day, "breakfast", "egg"), s.fix.kind).toBe(100);
  });

  it("never suggests eggs, even for a meal without them", () => {
    const tofu = chooseMeal("breakfast", meal("tofu-scramble"), planned, MEALS, TABLE);
    const off = edit(tofu, "lunch", (items) =>
      items.map((p) => (p.ingredient === "olive-oil-ev" ? { ...p, grams: p.grams + 25 } : p)),
    );
    for (const s of suggest(off)) {
      const ids = [s.fix.ingredient, s.fix.kind === "swap" ? s.fix.replacement : ""];
      for (const id of ids) expect(TABLE.get(id)?.tags ?? []).not.toContain("egg");
    }
  });

  it("keeps vegetables at their recipe amount, skips seasonings, and shows at most 3 of a kind", () => {
    const oily = edit(planned, "lunch", (items) =>
      items.map((p) => (p.ingredient === "olive-oil-ev" ? { ...p, grams: p.grams + 15 } : p)),
    );
    const recipe = meal("black-beans-rice").items;
    const all = suggest(oily);
    const count: Record<string, number> = {};
    for (const s of all) {
      count[s.fix.kind] = (count[s.fix.kind] ?? 0) + 1;
      const ing = TABLE.get(s.fix.ingredient)!;
      expect(macroGroup(ing), s.fix.ingredient).not.toBe("seasoning");
      if (ing.group !== "vegetable") continue;
      expect(s.fix.kind, s.fix.ingredient).toBe("adjust");
      if (s.fix.kind === "adjust")
        expect(s.fix.to).toBeGreaterThanOrEqual(recipe.find((r) => r.ingredient === ing.id)!.grams);
    }
    for (const n of Object.values(count)) expect(n).toBeLessThanOrEqual(3);
  });
});
