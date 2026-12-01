import { describe, expect, it } from "vite-plus/test";
import {
  decodeSaved,
  encodeSaved,
  EMPTY_DAY,
  generateDay,
  linkMeal,
  mealIn,
  MEALS,
  setLocked,
  TABLE,
  withTemplate,
  type Day,
  type MealTemplate,
} from "./index.ts";

const json = (v: unknown) => JSON.parse(JSON.stringify(v));
const decode = (v: unknown) => decodeSaved(json(v), MEALS, TABLE);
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
    const saved = decode(v1());
    expect(saved).toEqual({
      day: setLocked(generated, "breakfast", true),
      fitted: true,
      snapped: false,
    });
  });

  it("leaves out a meal that was not planned yet", () => {
    const value = v1();
    value.plan.lunch = null;
    expect(decode(value)?.day.meals.map((m) => m.slot)).toEqual(["breakfast"]);
  });

  it("treats a save without the fitted flag as hand-edited", () => {
    const { fitted: _, ...old } = v1();
    expect(decode(old)?.fitted).toBe(false);
  });

  it("gives rows of a save from before template rows their template row by ingredient", () => {
    const value = v1();
    const { breakfast, lunch } = value.plan;
    for (const p of [...breakfast.items, ...lunch.items]) delete p.templateRow;
    lunch.items[0].ingredient = "whey-liquid";
    const day = decode(value)!.day;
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
      expect(decode(value)).toBeNull();
  });

  it("drops a value of the wrong shape", () => {
    const plan = { breakfast: null, lunch: null };
    for (const value of [null, 3, "day", { plan: null }, { plan }, { plan, locks: {} }])
      expect(decode(value)).toBeNull();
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
    for (const value of [orphan, chained, twice, self])
      expect(decodeSaved(value, MEALS, TABLE)).toBeNull();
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
    for (const value of [unprefixed, unknownFood, noRole, empty, missing])
      expect(decodeSaved(value, MEALS, TABLE)).toBeNull();
  });

  it("drops a save from a version it does not know", () => {
    expect(
      decode({ ...json(encodeSaved({ day: generated, fitted: true, snapped: true })), v: 3 }),
    ).toBeNull();
  });
});
