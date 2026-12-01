import { describe, expect, it } from "vite-plus/test";
import {
  balanceDay,
  chooseMeal,
  EMPTY_DAY,
  evaluateDay,
  evaluateMeal,
  generateDay,
  MEALS,
  newDay,
  NO_LOCKS,
  restoreDay,
  swapMeal,
  TABLE,
  type DayPlan,
  type Locks,
  type MealTemplate,
} from "./index.ts";

/** Failed daily checks; the realism gate is asked for separately (`realistic`). */
const failing = (plan: DayPlan) =>
  evaluateDay(plan, MEALS, TABLE)
    .checks.filter((c) => !c.pass && c.id !== "realistic")
    .map((c) => `${c.id}: ${c.detail}`);
const realistic = (plan: DayPlan) =>
  evaluateDay(plan, MEALS, TABLE).checks.find((c) => c.id === "realistic")!;

const meal = (id: string): MealTemplate => MEALS.find((t) => t.id === id)!;
const choose = (slot: "breakfast" | "lunch", id: string, plan: DayPlan, locks: Locks = NO_LOCKS) =>
  chooseMeal(slot, meal(id), plan, locks, MEALS, TABLE);
const breakfasts = MEALS.filter((t) => t.slot === "breakfast");
const lunches = MEALS.filter((t) => t.slot === "lunch");

describe("generating a day", () => {
  it("fills an empty day with a breakfast and a lunch that meet every daily target", () => {
    const day = generateDay(EMPTY_DAY, NO_LOCKS, MEALS, TABLE);
    expect(day.breakfast).not.toBeNull();
    expect(day.lunch).not.toBeNull();
    expect(failing(day)).toEqual([]);
    expect(realistic(day).detail).toBe("ok");
  });

  it("plans a realistic day around any meal from the list", () => {
    for (const t of MEALS) {
      const day = choose(t.slot, t.id, EMPTY_DAY);
      expect(failing(day), t.id).toEqual([]);
      expect(realistic(day).detail, t.id).toBe("ok");
    }
  });

  it("balances any breakfast with any lunch from the list, nearly all of them realistic", () => {
    let real = 0;
    for (const b of breakfasts)
      for (const l of lunches) {
        const day = choose("lunch", l.id, choose("breakfast", b.id, EMPTY_DAY));
        expect(failing(day), `${b.id} + ${l.id}`).toEqual([]);
        if (realistic(day).pass) real++;
      }
    // Sweep of all 231 pairs (2026-11-30): every one on target before and after the fit
    // learned per-meal scales and caps; realistic went from 57 to 226. Never fewer.
    expect(real).toBeGreaterThanOrEqual(226);
  });

  it("picking a meal fills the other slot when it is empty", () => {
    const day = choose("lunch", "haystacks", EMPTY_DAY);
    expect(day.lunch?.template).toBe("haystacks");
    expect(day.breakfast).not.toBeNull();
    expect(failing(day)).toEqual([]);
  });
});

describe("locks", () => {
  it("a locked meal keeps its grams while the other is regenerated", () => {
    const start = choose(
      "lunch",
      "black-beans-rice",
      choose("breakfast", "overnight-oats", EMPTY_DAY),
    );
    const locks = { breakfast: true, lunch: false };
    const day = choose("lunch", "chili-seitan", start, locks);
    expect(day.breakfast).toEqual(start.breakfast);
    expect(day.lunch?.template).toBe("chili-seitan");
    expect(failing(day)).toEqual([]);
  });

  it("any meal fits around a locked meal", () => {
    const start = choose("lunch", "haystacks", choose("breakfast", "scrambled-eggs", EMPTY_DAY));
    for (const [slot, locks] of [
      ["lunch", { breakfast: true, lunch: false }],
      ["breakfast", { breakfast: false, lunch: true }],
    ] as const)
      for (const t of MEALS.filter((m) => m.slot === slot)) {
        const day = choose(slot, t.id, start, locks);
        expect(
          failing(day),
          `${t.id} around locked ${slot === "lunch" ? "breakfast" : "lunch"}`,
        ).toEqual([]);
      }
  });

  it("with both meals locked, balancing changes nothing", () => {
    const start = generateDay(EMPTY_DAY, NO_LOCKS, MEALS, TABLE);
    const edited = { ...start, lunch: { ...start.lunch!, items: start.lunch!.items.slice(1) } };
    expect(balanceDay(edited, { breakfast: true, lunch: true }, MEALS, TABLE)).toEqual(edited);
  });

  it("swapping moves to another meal and leaves the locked one alone", () => {
    const start = choose(
      "lunch",
      "black-beans-rice",
      choose("breakfast", "scrambled-eggs", EMPTY_DAY),
    );
    const locks = { breakfast: false, lunch: true };
    const day = swapMeal("breakfast", start, locks, MEALS, TABLE);
    expect(day.breakfast?.template).not.toBe("scrambled-eggs");
    expect(day.lunch).toEqual(start.lunch);
  });
});

describe("balancing", () => {
  it("keeps eggs whole and the walnuts at 1/4 cup", () => {
    const day = choose("breakfast", "scrambled-eggs", EMPTY_DAY);
    const grams = (id: string) => day.breakfast!.items.find((p) => p.ingredient === id)?.grams;
    expect(grams("egg")).toBe(150);
    expect(grams("walnuts")).toBe(29);
  });

  it("puts the walnuts back when the day has none", () => {
    const start = generateDay(EMPTY_DAY, NO_LOCKS, MEALS, TABLE);
    const noNuts: DayPlan = {
      ...start,
      breakfast: {
        ...start.breakfast!,
        items: start.breakfast!.items.filter((p) => p.ingredient !== "walnuts"),
      },
    };
    expect(failing(noNuts).some((f) => f.startsWith("walnuts"))).toBe(true);
    expect(failing(balanceDay(noNuts, NO_LOCKS, MEALS, TABLE))).toEqual([]);
  });

  it("keeps an ingredient the user added", () => {
    const start = generateDay(EMPTY_DAY, NO_LOCKS, MEALS, TABLE);
    const withCheese: DayPlan = {
      ...start,
      lunch: {
        ...start.lunch!,
        items: [...start.lunch!.items, { ingredient: "cheddar", grams: 30 }],
      },
    };
    const day = balanceDay(withCheese, NO_LOCKS, MEALS, TABLE);
    expect(day.lunch!.items.find((p) => p.ingredient === "cheddar")?.grams).toBeGreaterThan(0);
    expect(failing(day)).toEqual([]);
  });
});

describe("day checks", () => {
  it("sums grams times per-100 g values", () => {
    const egg = TABLE.get("egg")!.per100g;
    const walnut = TABLE.get("walnuts")!.per100g;
    const report = evaluateMeal(
      {
        template: "t",
        name: "t",
        items: [
          { ingredient: "egg", grams: 100 },
          { ingredient: "walnuts", grams: 50 },
        ],
      },
      TABLE,
    );
    expect(report.totals.kcal).toBeCloseTo(egg.kcal + walnut.kcal / 2);
    expect(report.totals.protein).toBeCloseTo(egg.protein + walnut.protein / 2);
    expect(report.eggs).toBe(2);
  });

  it("an empty day misses its meals and kcal", () => {
    const ids = failing(EMPTY_DAY).map((f) => f.split(":")[0]);
    expect(ids).toEqual(expect.arrayContaining(["meals", "kcal"]));
  });

  it("more than 3 eggs in a meal fails", () => {
    const day = choose("breakfast", "scrambled-eggs", EMPTY_DAY);
    day.breakfast!.items.find((p) => p.ingredient === "egg")!.grams = 200;
    expect(failing(day).some((f) => f.startsWith("eggs"))).toBe(true);
  });
});

describe("a new day", () => {
  it("keeps locked meals and changes the open one", () => {
    const start = choose("lunch", "haystacks", choose("breakfast", "scrambled-eggs", EMPTY_DAY));
    for (const locks of [
      NO_LOCKS,
      { breakfast: true, lunch: false },
      { breakfast: false, lunch: true },
    ]) {
      const day = newDay(start, locks, MEALS, TABLE);
      if (locks.breakfast) expect(day.breakfast).toEqual(start.breakfast);
      if (locks.lunch) expect(day.lunch).toEqual(start.lunch);
      const open = locks.breakfast ? "lunch" : "breakfast";
      expect(day[open]?.template).not.toBe(start[open]?.template);
    }
  });
});

describe("restoring a saved day", () => {
  const saved = () =>
    JSON.parse(
      JSON.stringify({
        plan: generateDay(EMPTY_DAY, NO_LOCKS, MEALS, TABLE),
        locks: NO_LOCKS,
        fitted: true,
      }),
    );

  it("brings back a day saved by this version", () => {
    const value = saved();
    expect(restoreDay(value, MEALS, TABLE)).toEqual(value);
  });

  it("treats a save from before the fitted flag as hand-edited", () => {
    const { fitted: _, ...old } = saved();
    expect(restoreDay(old, MEALS, TABLE)?.fitted).toBe(false);
  });

  it("gives rows of a save from before template rows their template row by ingredient", () => {
    const value = saved();
    const lunch = value.plan.lunch;
    for (const p of [...value.plan.breakfast.items, ...lunch.items]) delete p.templateRow;
    lunch.items[0].ingredient = "whey-liquid";
    const restored = restoreDay(value, MEALS, TABLE)!;
    expect(restored.plan.breakfast).toEqual(saved().plan.breakfast);
    expect(restored.plan.lunch!.items[0]!.templateRow).toBeUndefined();
    expect(restored.plan.lunch!.items.slice(1)).toEqual(saved().plan.lunch.items.slice(1));
  });

  it("drops a day that names an ingredient or meal the data no longer has", () => {
    const unknownIngredient = saved();
    unknownIngredient.plan.lunch.items[0].ingredient = "dragonfruit";
    expect(restoreDay(unknownIngredient, MEALS, TABLE)).toBeNull();
    const unknownMeal = saved();
    unknownMeal.plan.breakfast.template = "gone";
    expect(restoreDay(unknownMeal, MEALS, TABLE)).toBeNull();
  });

  it("drops a value of the wrong shape", () => {
    for (const value of [null, { plan: null }, { plan: EMPTY_DAY }, { plan: EMPTY_DAY, locks: {} }])
      expect(restoreDay(value, MEALS, TABLE)).toBeNull();
    const badGrams = saved();
    badGrams.plan.lunch.items[0].grams = null;
    expect(restoreDay(badGrams, MEALS, TABLE)).toBeNull();
  });
});
