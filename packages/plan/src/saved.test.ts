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

  const pancakeTemplate = MEALS.find((t) => t.id === "whole-wheat-pancakes")!;
  const pancakes = withTemplate(generated, "breakfast", pancakeTemplate);

  it("keeps a swapped row on its template row, even swapped to a food the meal has (a swap keeps the row's bounds)", () => {
    const items = mealIn(pancakes, "breakfast")!.items;
    const row = (id: string) => items.findIndex((p) => p.ingredient === id);
    const to = { "blueberries-frozen": "walnuts", "applesauce-unsweetened": "strawberries-frozen" };
    const swapped = setItems(
      pancakes,
      "breakfast",
      items.map((p) => {
        const food = to[p.ingredient as keyof typeof to];
        return food ? { ...p, ingredient: food } : p;
      }),
    );
    const after = mealIn(swapped, "breakfast")!.items;
    expect(after[row("blueberries-frozen")]).toMatchObject({
      ingredient: "walnuts",
      templateRow: row("blueberries-frozen"),
    });
    const saved = { day: swapped, fitted: true, snapped: false };
    expect(decode(json(encodeSaved(saved, MEALS)))).toEqual(saved);
  });

  /** A save of the pancake breakfast with these rows, its template's rows as given (none: not said). */
  function savedPancakes(rows: readonly (readonly [string, number])[], templateRows?: string[]) {
    const value = json(encodeSaved({ day: pancakes, fitted: true, snapped: true }, MEALS));
    const breakfast = value.day.meals.find((m: { slot: string }) => m.slot === "breakfast");
    breakfast.items = rows.map(([ingredient, grams], templateRow) => ({
      ingredient,
      grams,
      templateRow,
    }));
    if (templateRows) breakfast.rows = templateRows;
    else delete breakfast.rows;
    return mealIn(decode(value)!.day, "breakfast")!.items;
  }
  /** Each row tied to its food's row in the template, or to none when the template lacks it. */
  const tiedByFood = (items: { ingredient: string; templateRow?: number }[]) => {
    for (const p of items) {
      const at = pancakeTemplate.items.findIndex((t) => t.ingredient === p.ingredient);
      expect(p.templateRow, p.ingredient).toBe(at < 0 ? undefined : at);
    }
  };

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
    // Saved before saves named their template's rows, and after.
    for (const templateRows of [undefined, old.map(([id]) => id)]) {
      const items = savedPancakes(old, templateRows);
      expect(items.map((p) => [p.ingredient, p.grams])).toEqual(old);
      tiedByFood(items);
    }
  });

  it("ties rows by food when one template row changed in place since the save", () => {
    // Saved when the template's first row was flour, every other row as now.
    const current = pancakeTemplate.items.map((t) => [t.ingredient, t.grams] as const);
    const rows = [["whole-wheat-flour", 50] as const, ...current.slice(1)];
    const items = savedPancakes(
      rows,
      rows.map(([id]) => id),
    );
    expect(items[0]).toEqual({ ingredient: "whole-wheat-flour", grams: 50 });
    tiedByFood(items);
  });

  it("keeps an ingredient's lock across a save and reload; a save without locks has none", () => {
    const items = mealIn(generated, "lunch")!.items.map((p, i) =>
      i === 0 ? { ...p, locked: true } : p,
    );
    const day = setItems(generated, "lunch", items);
    const saved = { day, fitted: false, snapped: false };
    expect(decode(json(encodeSaved(saved, MEALS)))).toEqual(saved);
    const old = json(encodeSaved({ day: generated, fitted: true, snapped: true }, MEALS));
    expect(mealIn(decode(old)!.day, "lunch")!.items.some((p) => p.locked)).toBe(false);
    // Rows tied again by food (an older template) keep their lock too.
    const value = json(encodeSaved(saved, MEALS));
    const lunch = value.day.meals.find((m: { slot: string }) => m.slot === "lunch");
    delete lunch.rows;
    for (const p of lunch.items) delete p.templateRow;
    expect(mealIn(decode(value)!.day, "lunch")!.items[0]!.locked).toBe(true);
    const bad = json(encodeSaved(saved, MEALS));
    bad.day.meals.find((m: { slot: string }) => m.slot === "lunch").items[0].locked = "yes";
    expect(decode(bad)).toBeNull();
  });

  it("brings back every kind of day as it was", () => {
    for (const day of [EMPTY_DAY, generated, linked, withBowl, setLocked(linked, "extra", true)])
      for (const [fitted, snapped] of [
        [true, true],
        [true, false],
        [false, false],
      ] as const)
        expect(decode(encodeSaved({ day, fitted, snapped }, MEALS))).toEqual({
          day,
          fitted,
          snapped,
        });
  });

  it("drops a day whose copies have no meal to copy, or with a slot twice", () => {
    const encoded = json(encodeSaved({ day: linked, fitted: true, snapped: true }, MEALS));
    const orphan = json(encoded);
    orphan.day.meals = orphan.day.meals.filter((m: { slot: string }) => m.slot !== "breakfast");
    const chained = json(
      encodeSaved({ day: linkMeal(linked, "lunch", "extra"), fitted: true, snapped: true }, MEALS),
    );
    chained.day.meals[1] = { slot: "lunch", link: "extra" };
    const twice = json(encoded);
    twice.day.meals.push(twice.day.meals[0]);
    const self = json(encoded);
    self.day.meals[2] = { slot: "extra", link: "extra" };
    for (const value of [orphan, chained, twice, self]) expect(decode(value)).toBeNull();
  });

  it("drops a day with a made-up meal that does not check out", () => {
    const encoded = json(encodeSaved({ day: withBowl, fitted: true, snapped: true }, MEALS));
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
      decode({
        ...json(encodeSaved({ day: generated, fitted: true, snapped: true }, MEALS)),
        v: 3,
      }),
    ).toBeNull();
  });
});

describe("opening the planner", () => {
  const current = json(encodeSaved({ day: generated, fitted: true, snapped: true }, MEALS));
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
