import { describe, expect, it } from "vite-plus/test";
import {
  addMeal,
  balanceDay,
  EMPTY_DAY,
  evaluateDay,
  fixDay,
  generateDay,
  linkMeal,
  mealIn,
  MEALS,
  newDay,
  options,
  planned,
  removeMeal,
  setItems,
  setLocked,
  TABLE,
  unlinkMeal,
  withTemplate,
  type Day,
  type Slot,
} from "./index.ts";

const template = (id: string) => MEALS.find((t) => t.id === id)!;
const breakfasts = MEALS.filter((t) => t.slot === "breakfast");
const lunches = MEALS.filter((t) => t.slot === "lunch");
const pair = (b: string, l: string) =>
  withTemplate(withTemplate(EMPTY_DAY, "breakfast", template(b)), "lunch", template(l));
const balance = (day: Day) => balanceDay(day, MEALS, TABLE);
const report = (day: Day) => evaluateDay(day, MEALS, TABLE);
const failing = (day: Day) =>
  report(day)
    .checks.filter((c) => !c.pass)
    .map((c) => `${c.id}: ${c.detail}`);
const onTarget = (day: Day) =>
  report(day)
    .checks.filter((c) => c.id === "kcal" || c.id === "macros")
    .every((c) => c.pass);
const walnutRows = (day: Day, slot: Slot) =>
  mealIn(day, slot)!
    .items.filter((p) => p.ingredient === "walnuts")
    .map((p) => p.grams);

describe("the same meal twice", () => {
  const day = balance(linkMeal(pair("scrambled-eggs", "black-beans-rice"), "extra", "breakfast"));

  it("is one meal counted twice: the copy is the meal, and edits and the lock go to it", () => {
    const [breakfast, lunch, extra] = planned(day);
    expect(extra).toEqual({ slot: "extra", meal: breakfast!.meal, link: "breakfast", count: 2 });
    const { totals } = report(day);
    const meals = report(day).meals;
    expect(totals.kcal).toBeCloseTo(2 * meals.breakfast!.totals.kcal + meals.lunch!.totals.kcal);
    expect(meals.extra).toEqual(meals.breakfast);
    expect(lunch!.count).toBe(1);

    const items = mealIn(day, "extra")!.items.slice(1);
    const edited = setItems(day, "extra", items);
    expect(mealIn(edited, "breakfast")!.items).toEqual(items);
    expect(mealIn(setLocked(day, "extra", true), "breakfast")!.locked).toBe(true);
  });

  it("unlinks into a free copy with the same grams and lock, its own from then on", () => {
    const locked = setLocked(day, "breakfast", true);
    const free = unlinkMeal(locked, "extra");
    expect(mealIn(free, "extra")).toEqual({ ...mealIn(locked, "breakfast")!, slot: "extra" });
    expect(planned(free).map((p) => p.count)).toEqual([1, 1, 1]);
    const edited = setItems(free, "extra", []);
    expect(mealIn(edited, "breakfast")).toEqual(mealIn(locked, "breakfast"));
  });

  it("hands a meal's grams to its first copy when the meal is taken out", () => {
    const both = linkMeal(day, "lunch", "breakfast");
    const left = removeMeal(both, "breakfast");
    expect(mealIn(left, "lunch")).toEqual({ ...mealIn(both, "breakfast")!, slot: "lunch" });
    expect(planned(left).map((p) => [p.slot, p.link, p.count])).toEqual([
      ["lunch", undefined, 2],
      ["extra", "lunch", 2],
    ]);
  });

  it("takes a meal's copies along when the meal itself becomes a copy", () => {
    const moved = linkMeal(day, "breakfast", "lunch");
    expect(planned(moved).map((p) => [p.slot, p.link, p.count])).toEqual([
      ["breakfast", "lunch", 3],
      ["lunch", undefined, 3],
      ["extra", "lunch", 3],
    ]);
  });

  it("keeps the day's walnuts at 1/4 cup for every pair of meals, linked and unlinked", () => {
    const days = breakfasts.flatMap((b) =>
      lunches.flatMap((l) => {
        const linked = balance(linkMeal(pair(b.id, l.id), "extra", "breakfast"));
        const free = balance(unlinkMeal(linked, "extra"));
        const lunchTwice = balance(linkMeal(pair(b.id, l.id), "extra", "lunch"));
        return [{ linked, free, lunchTwice, at: `${b.id} + ${l.id}` }];
      }),
    );
    let linkedOn = 0;
    for (const { linked, free, lunchTwice, at } of days) {
      for (const d of [linked, free, lunchTwice]) expect(report(d).walnuts, at).toBeCloseTo(29, 9);
      // Linked: one row of 14.5 g eaten twice; unlinked: 14.5 g in each copy.
      expect(walnutRows(linked, "breakfast"), at).toEqual([14.5]);
      expect(walnutRows(free, "breakfast"), at).toEqual([14.5]);
      expect(walnutRows(free, "extra"), at).toEqual([14.5]);
      expect(walnutRows(lunchTwice, "breakfast"), at).toEqual([29]);
      if (onTarget(linked)) linkedOn++;
    }
    // 2026-11-30: 225 of 231 days with breakfast twice are on target (kcal range, +/-2 pts).
    // 2026-12-01: 220, as the user asked for a normal bowl of overnight oats (30-60 g oats,
    // at most 300 g soy milk); two such bowls in a day carry more carbs. Rice at 1/4 to 1/3
    // of the beans and steamed broccoli: 222. 2026-12-05, protein powder at most 2 scoops in a
    // shake or yogurt: two pancake breakfasts (each at least 120 g pancakes, 240 g soy milk and
    // 50 g tofu) leave too little of the day for protein; 20 of their 21 days miss it: 203.
    // 2026-12-22, the day capped at 1770 kcal: 202.
    expect(linkedOn).toBeGreaterThanOrEqual(202);
  });

  it("puts the walnuts in a meal eaten twice at half the 1/4 cup each", () => {
    for (const l of lunches) {
      const twice = balance(linkMeal(pair("scrambled-eggs", l.id), "breakfast", "lunch"));
      expect(walnutRows(twice, "lunch"), l.id).toEqual([14.5]);
      expect(report(twice).walnuts, l.id).toBe(29);
    }
  });

  it("counts every copy in what to change: the smallest adjustment that gets back on target", () => {
    const grams = (d: Day, g: (n: number) => number) =>
      setItems(
        d,
        "breakfast",
        mealIn(d, "breakfast")!.items.map((p) =>
          p.ingredient === "cottage-cheese" ? { ...p, grams: g(p.grams) } : p,
        ),
      );
    const cheesy = grams(day, (g) => g + 40);
    expect(onTarget(cheesy)).toBe(false);
    const { fix, day: fixed } = fixDay(cheesy, MEALS, TABLE)!.suggestions.find(
      (s) => s.fix.kind === "adjust" && s.fix.ingredient === "cottage-cheese",
    )!;
    expect(fix.kind === "adjust" && fix.to < fix.from).toBe(true);
    expect(onTarget(fixed)).toBe(true);
    // A gram less of a change, eaten twice, misses.
    expect(onTarget(grams(fixed, (g) => g + 1))).toBe(false);
  });
});

describe("a third meal", () => {
  const start = generateDay(EMPTY_DAY, MEALS, TABLE);

  it("can be any meal from either list", () => {
    expect(
      options("extra", start, MEALS, TABLE)
        .map((o) => o.template.id)
        .sort(),
    ).toEqual(MEALS.map((t) => t.id).sort());
  });

  it("is added as the best-fitting meal, with each meal a third of the day or so", () => {
    for (const b of breakfasts.slice(0, 3))
      for (const l of lunches.slice(0, 3)) {
        const day = addMeal("extra", balance(pair(b.id, l.id)), MEALS, TABLE);
        expect(mealIn(day, "extra"), `${b.id} + ${l.id}`).toBeDefined();
        expect(failing(day), `${b.id} + ${l.id}`).toEqual([]);
      }
  });

  it("stays in a new day", () => {
    const day = addMeal("extra", start, MEALS, TABLE);
    expect(mealIn(newDay(day, MEALS, TABLE), "extra")).toBeDefined();
    expect(mealIn(newDay(start, MEALS, TABLE), "extra")).toBeUndefined();
  });
});
