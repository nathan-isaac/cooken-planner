import { describe, expect, it } from "vite-plus/test";
import {
  encodeSaved,
  EMPTY_DAY,
  generateDay,
  linkMeal,
  mealIn,
  MEALS,
  openSaved,
  setItems,
  setLocked,
  TABLE,
  withTemplate,
  type Day,
  type MealTemplate,
} from "./index.ts";

const json = (v: unknown) => JSON.parse(JSON.stringify(v));
/** The saves as the browser keeps them; `undefined` for one it does not have. */
const open = (current: unknown, previous?: unknown) =>
  openSaved(
    {
      current: current === undefined ? null : JSON.stringify(current),
      previous: previous === undefined ? null : JSON.stringify(previous),
    },
    MEALS,
    TABLE,
  );
/** This version's save read back. */
const decode = (v: unknown) => open(v).saved;
/** A save from before v2, with no v2 save beside it. */
const decodeOld = (v: unknown) => open(undefined, v).saved;
const generated = generateDay(EMPTY_DAY, MEALS, TABLE);
const meal = (day: Day, slot: "breakfast" | "lunch") => {
  const { template, name, items } = mealIn(day, slot)!;
  return { template, name, items };
};
/** A save as the planner wrote it before a day was a list of meals. */
const v1 = () =>
  json({
    plan: { breakfast: meal(generated, "breakfast"), lunch: meal(generated, "lunch") },
    locks: { breakfast: true, lunch: false },
    fitted: true,
  });

describe("reading a save from before a day was a list of meals", () => {
  it("brings back breakfast and lunch with their locks", () => {
    const saved = decodeOld(v1());
    expect(saved).toEqual({
      day: setLocked(generated, "breakfast", true),
      fitted: true,
      snapped: false,
    });
  });

  it("leaves out a meal that was not planned yet", () => {
    const value = v1();
    value.plan.lunch = null;
    expect(decodeOld(value)?.day.meals.map((m) => m.slot)).toEqual(["breakfast"]);
  });

  it("treats a save without the fitted flag as hand-edited", () => {
    const { fitted: _, ...old } = v1();
    expect(decodeOld(old)?.fitted).toBe(false);
  });

  it("gives rows of a save from before template rows their template row by ingredient", () => {
    const value = v1();
    const { breakfast, lunch } = value.plan;
    for (const p of [...breakfast.items, ...lunch.items]) delete p.templateRow;
    lunch.items[0].ingredient = "whey-liquid";
    const day = decodeOld(value)!.day;
    expect(mealIn(day, "breakfast")!.items).toEqual(mealIn(generated, "breakfast")!.items);
    expect(mealIn(day, "lunch")!.items[0]!.templateRow).toBeUndefined();
    expect(mealIn(day, "lunch")!.items.slice(1)).toEqual(
      mealIn(generated, "lunch")!.items.slice(1),
    );
  });

  it("drops a save naming an ingredient or meal the data no longer has, or with bad grams", () => {
    const unknownIngredient = v1();
    unknownIngredient.plan.lunch.items[0].ingredient = "dragonfruit";
    const unknownMeal = v1();
    unknownMeal.plan.breakfast.template = "gone";
    const badGrams = v1();
    badGrams.plan.lunch.items[0].grams = null;
    const negative = v1();
    negative.plan.lunch.items[1].grams = -5;
    for (const value of [unknownIngredient, unknownMeal, badGrams, negative])
      expect(decodeOld(value)).toBeNull();
  });

  it("drops a value of the wrong shape", () => {
    const plan = { breakfast: null, lunch: null };
    for (const value of [null, 3, "day", { plan: null }, { plan }, { plan, locks: {} }])
      expect(decodeOld(value)).toBeNull();
  });
});

describe("saving a day", () => {
  const bowl: MealTemplate = {
    id: "adhoc:bowl",
    name: "Rice bowl",
    slot: "lunch",
    items: [
      { ingredient: "brown-rice-cooked", grams: 150, role: "grain", min: 60, max: 300 },
      { ingredient: "black-beans-cooked", grams: 150, role: "legume", min: 60, max: 300 },
    ],
  };
  const withBowl: Day = { ...withTemplate(generated, "extra", bowl), adhoc: [bowl] };
  const linked = linkMeal(generated, "extra", "breakfast");

  it("keeps a swapped row on its template row (a swap keeps the row's bounds)", () => {
    const pancakes = withTemplate(
      generated,
      "breakfast",
      MEALS.find((t) => t.id === "whole-wheat-pancakes")!,
    );
    const items = mealIn(pancakes, "breakfast")!.items;
    const blueberries = items.findIndex((p) => p.ingredient === "blueberries-frozen");
    const swapped = setItems(
      pancakes,
      "breakfast",
      items.map((p, i) => (i === blueberries ? { ...p, ingredient: "strawberries-frozen" } : p)),
    );
    expect(mealIn(swapped, "breakfast")!.items[blueberries]!.templateRow).toBeDefined();
    const saved = { day: swapped, fitted: true, snapped: false };
    expect(decode(json(encodeSaved(saved)))).toEqual(saved);
  });

  it("ties rows by food when the meal's template rows changed since the save (2026-12-05)", () => {
    // The pancake breakfast as saved before its four batter rows became one row of pancakes.
    const old = [
      ["whole-wheat-flour", 27],
      ["sugar", 2],
      ["baking-powder", 2],
      ["avocado-oil", 2],
      ["vegan-protein-vanilla", 104],
      ["almond-butter", 20],
      ["flaxseed", 9],
      ["applesauce-unsweetened", 18],
      ["walnuts", 29],
      ["blueberries-frozen", 78],
    ] as const;
    const template = MEALS.find((t) => t.id === "whole-wheat-pancakes")!;
    const value = json(
      encodeSaved({
        day: withTemplate(generated, "breakfast", template),
        fitted: true,
        snapped: true,
      }),
    );
    const breakfast = value.day.meals.find((m: { slot: string }) => m.slot === "breakfast");
    breakfast.items = old.map(([ingredient, grams], templateRow) => ({
      ingredient,
      grams,
      templateRow,
    }));
    const items = mealIn(decode(value)!.day, "breakfast")!.items;
    expect(items.map((p) => [p.ingredient, p.grams])).toEqual(old);
    for (const p of items) {
      const at = template.items.findIndex((t) => t.ingredient === p.ingredient);
      expect(p.templateRow, p.ingredient).toBe(at < 0 ? undefined : at);
    }
  });

  it("brings back every kind of day as it was", () => {
    for (const day of [EMPTY_DAY, generated, linked, withBowl, setLocked(linked, "extra", true)])
      for (const [fitted, snapped] of [
        [true, true],
        [true, false],
        [false, false],
      ] as const)
        expect(decode(encodeSaved({ day, fitted, snapped }))).toEqual({ day, fitted, snapped });
  });

  it("drops a day whose copies have no meal to copy, or with a slot twice", () => {
    const encoded = json(encodeSaved({ day: linked, fitted: true, snapped: true }));
    const orphan = json(encoded);
    orphan.day.meals = orphan.day.meals.filter((m: { slot: string }) => m.slot !== "breakfast");
    const chained = json(
      encodeSaved({ day: linkMeal(linked, "lunch", "extra"), fitted: true, snapped: true }),
    );
    chained.day.meals[1] = { slot: "lunch", link: "extra" };
    const twice = json(encoded);
    twice.day.meals.push(twice.day.meals[0]);
    const self = json(encoded);
    self.day.meals[2] = { slot: "extra", link: "extra" };
    for (const value of [orphan, chained, twice, self]) expect(decode(value)).toBeNull();
  });

  it("drops a day with a made-up meal that does not check out", () => {
    const encoded = json(encodeSaved({ day: withBowl, fitted: true, snapped: true }));
    const unprefixed = json(encoded);
    unprefixed.day.adhoc[0].id = "bowl";
    const unknownFood = json(encoded);
    unknownFood.day.adhoc[0].items[0].ingredient = "dragonfruit";
    const noRole = json(encoded);
    noRole.day.adhoc[0].items[0].role = "snack";
    const empty = json(encoded);
    empty.day.adhoc[0].items = [];
    const missing = json(encoded);
    missing.day.adhoc = [];
    const inverted = json(encoded);
    Object.assign(inverted.day.adhoc[0].items[0], { min: 300, max: 60 });
    const outside = json(encoded);
    outside.day.adhoc[0].items[1].grams = 400;
    const fixedWithBounds = json(encoded);
    fixedWithBounds.day.adhoc[0].items[0].fixed = true;
    const bad = [
      unprefixed,
      unknownFood,
      noRole,
      empty,
      missing,
      inverted,
      outside,
      fixedWithBounds,
    ];
    for (const value of bad) expect(decode(value)).toBeNull();
  });

  it("drops a save from a version it does not know", () => {
    expect(
      decode({ ...json(encodeSaved({ day: generated, fitted: true, snapped: true })), v: 3 }),
    ).toBeNull();
  });
});

describe("opening the planner", () => {
  const current = json(encodeSaved({ day: generated, fitted: true, snapped: true }));
  const old = v1();
  const broken = json(current);
  broken.day.meals[0].template = "gone";

  it("opens this version's save, else the one from before", () => {
    expect(open(current, old)).toEqual({
      saved: { day: generated, fitted: true, snapped: true },
      unreadable: false,
    });
    expect(open(undefined, old)).toEqual({ saved: decodeOld(old), unreadable: false });
    expect(open(undefined)).toEqual({ saved: null, unreadable: false });
  });

  it("never falls back to the older save when this version's no longer reads", () => {
    expect(open(broken, old)).toEqual({ saved: null, unreadable: true });
    const notJson = openSaved({ current: "{v:2", previous: JSON.stringify(old) }, MEALS, TABLE);
    expect(notJson).toEqual({ saved: null, unreadable: true });
  });
});
