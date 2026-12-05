import { describe, expect, it } from "vite-plus/test";
import {
  balanceDay,
  chooseMeal,
  EMPTY_DAY,
  evaluateDay,
  evaluateMeal,
  generateDay,
  mealIn,
  MEALS,
  newDay,
  setItems,
  setLocked,
  swapMeal,
  TABLE,
  type Day,
  type MealTemplate,
  type Slot,
} from "./index.ts";

/** Failed daily checks; the realism gate is asked for separately (`realistic`). */
const failing = (day: Day) =>
  evaluateDay(day, MEALS, TABLE)
    .checks.filter((c) => !c.pass && c.id !== "realistic")
    .map((c) => `${c.id}: ${c.detail}`);
const realistic = (day: Day) =>
  evaluateDay(day, MEALS, TABLE).checks.find((c) => c.id === "realistic")!;

const meal = (id: string): MealTemplate => MEALS.find((t) => t.id === id)!;
const choose = (slot: Slot, id: string, day: Day) => chooseMeal(slot, meal(id), day, MEALS, TABLE);
const lock = (day: Day, ...slots: Slot[]) => slots.reduce((d, s) => setLocked(d, s, true), day);
const at = (day: Day, slot: Slot) => mealIn(day, slot);
const breakfasts = MEALS.filter((t) => t.slot === "breakfast");
const lunches = MEALS.filter((t) => t.slot === "lunch");

describe("generating a day", () => {
  it("fills an empty day with a breakfast and a lunch that meet every daily target", () => {
    const day = generateDay(EMPTY_DAY, MEALS, TABLE);
    expect(at(day, "breakfast")).toBeDefined();
    expect(at(day, "lunch")).toBeDefined();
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

  // Fits all 231 pairs: about 2-5 s, past the 5 s default when the other test files run alongside.
  const SWEEP_TIMEOUT = 30_000;

  it(
    "balances any breakfast with any lunch from the list, nearly all of them realistic",
    () => {
      let real = 0;
      for (const b of breakfasts)
        for (const l of lunches) {
          const day = choose("lunch", l.id, choose("breakfast", b.id, EMPTY_DAY));
          expect(failing(day), `${b.id} + ${l.id}`).toEqual([]);
          if (realistic(day).pass) real++;
        }
      // Sweep of all 231 pairs (2026-11-30): every one on target before and after the fit
      // learned per-meal scales and caps; realistic went from 57 to 226. 2026-12-01, seitan
      // weighed (2150 g a batch) and the plate cap at 1000 g: 229. Rice at 1/4 to 1/3 of
      // the beans, steamed broccoli, and the fit taking the first aim that leaves every meal
      // realistic: 231. Never fewer.
      expect(real).toBeGreaterThanOrEqual(231);
    },
    SWEEP_TIMEOUT,
  );

  it("fits overnight oats to a normal bowl with any lunch (2026-12-01: more oats, less soy milk)", () => {
    for (const l of lunches) {
      const bowl = at(
        choose("lunch", l.id, choose("breakfast", "overnight-oats", EMPTY_DAY)),
        "breakfast",
      )!;
      const grams = (id: string) => bowl.items.find((p) => p.ingredient === id)?.grams ?? 0;
      expect(grams("rolled-oats"), l.id).toBeGreaterThanOrEqual(30);
      expect(grams("soy-milk-unsweetened"), l.id).toBeLessThanOrEqual(300);
      expect(
        bowl.items.reduce((g, p) => g + p.grams, 0),
        l.id,
      ).toBeLessThanOrEqual(650);
    }
  });

  it("makes the pancake breakfast of finished pancakes in grams, not their batter (2026-12-05)", () => {
    const items = meal("whole-wheat-pancakes").items.map((i) => i.ingredient);
    expect(items).toContain("pancakes-whole-wheat-homemade");
    for (const part of ["whole-wheat-flour", "sugar", "baking-powder", "avocado-oil"])
      expect(items).not.toContain(part);
    for (const l of lunches) {
      const day = choose("lunch", l.id, choose("breakfast", "whole-wheat-pancakes", EMPTY_DAY));
      const pancakes = at(day, "breakfast")!.items.find(
        (p) => p.ingredient === "pancakes-whole-wheat-homemade",
      );
      expect(pancakes?.grams, l.id).toBeGreaterThanOrEqual(60);
      expect(realistic(day).detail, l.id).toBe("ok");
    }
  });

  it("picking a meal fills the other slot when it is empty", () => {
    const day = choose("lunch", "haystacks", EMPTY_DAY);
    expect(at(day, "lunch")?.template).toBe("haystacks");
    expect(at(day, "breakfast")).toBeDefined();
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
    const day = choose("lunch", "chili-seitan", lock(start, "breakfast"));
    expect(at(day, "breakfast")).toEqual(at(lock(start, "breakfast"), "breakfast"));
    expect(at(day, "lunch")?.template).toBe("chili-seitan");
    expect(failing(day)).toEqual([]);
  });

  it("any meal fits around a locked meal", () => {
    const start = choose("lunch", "haystacks", choose("breakfast", "scrambled-eggs", EMPTY_DAY));
    // 2026-12-01, the rice rule (rice 1/4 to 1/3 of the beans): haystacks fitted around
    // scrambled eggs is 930 kcal at 41% carbs, its rice tied to its beans. Every overnight
    // oats bowl (at its floors and caps) still brings 25% carbs, so the day lands at 33%.
    const misses: Record<string, string[]> = {
      "overnight-oats around locked lunch": ["macros: 30% / 33% / 36%"],
    };
    for (const [slot, other] of [
      ["lunch", "breakfast"],
      ["breakfast", "lunch"],
    ] as const)
      for (const t of MEALS.filter((m) => m.slot === slot)) {
        const day = choose(slot, t.id, lock(start, other));
        const where = `${t.id} around locked ${other}`;
        expect(failing(day), where).toEqual(misses[where] ?? []);
      }
  });

  it("with both meals locked, balancing changes nothing", () => {
    const start = generateDay(EMPTY_DAY, MEALS, TABLE);
    const edited = lock(
      setItems(start, "lunch", at(start, "lunch")!.items.slice(1)),
      "breakfast",
      "lunch",
    );
    expect(balanceDay(edited, MEALS, TABLE)).toEqual(edited);
  });

  it("swapping moves to another meal and leaves the locked one alone", () => {
    const start = choose(
      "lunch",
      "black-beans-rice",
      choose("breakfast", "scrambled-eggs", EMPTY_DAY),
    );
    const locked = lock(start, "lunch");
    const day = swapMeal("breakfast", locked, MEALS, TABLE);
    expect(at(day, "breakfast")?.template).not.toBe("scrambled-eggs");
    expect(at(day, "lunch")).toEqual(at(locked, "lunch"));
  });
});

describe("balancing", () => {
  it("keeps eggs whole and the walnuts at 1/4 cup", () => {
    const day = choose("breakfast", "scrambled-eggs", EMPTY_DAY);
    const grams = (id: string) =>
      at(day, "breakfast")!.items.find((p) => p.ingredient === id)?.grams;
    expect(grams("egg")).toBe(150);
    expect(grams("walnuts")).toBe(29);
  });

  it("puts the walnuts back when the day has none", () => {
    const start = generateDay(EMPTY_DAY, MEALS, TABLE);
    const items = at(start, "breakfast")!.items.filter((p) => p.ingredient !== "walnuts");
    const noNuts = setItems(start, "breakfast", items);
    expect(failing(noNuts).some((f) => f.startsWith("walnuts"))).toBe(true);
    expect(failing(balanceDay(noNuts, MEALS, TABLE))).toEqual([]);
  });

  it("keeps an ingredient the user added", () => {
    const start = generateDay(EMPTY_DAY, MEALS, TABLE);
    const items = [...at(start, "lunch")!.items, { ingredient: "cheddar", grams: 30 }];
    const day = balanceDay(setItems(start, "lunch", items), MEALS, TABLE);
    expect(at(day, "lunch")!.items.find((p) => p.ingredient === "cheddar")?.grams).toBeGreaterThan(
      0,
    );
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
    at(day, "breakfast")!.items.find((p) => p.ingredient === "egg")!.grams = 200;
    expect(failing(day).some((f) => f.startsWith("eggs"))).toBe(true);
  });
});

describe("a new day", () => {
  it("keeps locked meals and changes the open one", () => {
    const start = choose("lunch", "haystacks", choose("breakfast", "scrambled-eggs", EMPTY_DAY));
    for (const locked of [[], ["breakfast"], ["lunch"]] as Slot[][]) {
      const before = lock(start, ...locked);
      const day = newDay(before, MEALS, TABLE);
      for (const slot of locked) expect(at(day, slot)).toEqual(at(before, slot));
      const open = locked.includes("breakfast") ? "lunch" : "breakfast";
      expect(at(day, open)?.template).not.toBe(at(start, open)?.template);
    }
  });
});
