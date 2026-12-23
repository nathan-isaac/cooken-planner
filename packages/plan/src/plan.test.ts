import { describe, expect, it } from "vite-plus/test";
import {
  balanceDay,
  chooseMeal,
  EMPTY_DAY,
  evaluateDay,
  evaluateMeal,
  fixDay,
  generateDay,
  mealIn,
  MEALS,
  newDay,
  setItems,
  setLocked,
  setRowLocked,
  snapDay,
  swapInDay,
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
      // 2026-12-05, protein powder at most 2 scoops: pancakes + garbanzos missed 30% protein;
      // 2026-12-06, the pancake batch weighed (796 g, not the 725 g estimate): every pair meets.
      // 2026-12-22, the day capped at 1770 kcal (was 1800): pancakes + garbanzos cannot reach
      // 40 g fiber and 30% protein under it, and no aim meets the day.
      const misses: Record<string, string[]> = {
        "whole-wheat-pancakes + garbanzos-rice": [
          "kcal: 1774 kcal",
          "macros: 29% / 32% / 38%",
          "fiber-veg: 40 g fiber, 430 g vegetables",
        ],
      };
      let real = 0;
      for (const b of breakfasts)
        for (const l of lunches) {
          const day = choose("lunch", l.id, choose("breakfast", b.id, EMPTY_DAY));
          const where = `${b.id} + ${l.id}`;
          expect(failing(day), where).toEqual(misses[where] ?? []);
          if (realistic(day).pass) real++;
        }
      // Sweep of all 231 pairs (2026-11-30): every one on target before and after the fit
      // learned per-meal scales and caps; realistic went from 57 to 226. 2026-12-01, seitan
      // weighed (2150 g a batch) and the plate cap at 1000 g: 229. Rice at 1/4 to 1/3 of
      // the beans, steamed broccoli, and the fit taking the first aim that leaves every meal
      // realistic: 231. Protein powder at most 2 scoops, in a shake or yogurt: 231. Never fewer.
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
    // 2026-12-05, protein powder at most 2 scoops and a fifth of its liquid: overnight oats lands
    // at 29% protein, and the pancake breakfast (at least 120 g pancakes) at 28%.
    const misses: Record<string, string[]> = {
      "overnight-oats around locked lunch": ["macros: 29% / 34% / 38%"],
      // 2026-12-22, the day capped at 1770 kcal: the pancake breakfast also lands over it.
      "whole-wheat-pancakes around locked lunch": ["kcal: 1777 kcal", "macros: 27% / 34% / 39%"],
      // 2026-12-06: with broccoli at most 200 g, black beans, seitan steaks, salmon and chicken
      // breast missed 40 g fiber around the locked eggs until each got a second vegetable.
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

describe("the pancake breakfast (2026-12-05)", () => {
  const pancakes = meal("whole-wheat-pancakes");
  const start = choose("lunch", "pinto-beans-rice", choose("breakfast", pancakes.id, EMPTY_DAY));
  const grams = (day: Day, id: string) =>
    at(day, "breakfast")!.items.find((p) => p.ingredient === id)?.grams ?? 0;

  it("turns the user's breakfast of 116 g powder and half a pancake into a realistic one", () => {
    // As the user got it: 70 g pancakes, 116 g dry powder and 31 g yogurt passed as realistic.
    const got: [string, number][] = [
      ["pancakes-whole-wheat-homemade", 70],
      ["vegan-protein-vanilla", 116],
      ["almond-butter", 16],
      ["flaxseed", 5],
      ["applesauce-unsweetened", 31],
      ["walnuts", 29],
      ["blueberries-frozen", 58],
      ["yogurt-whole-plain", 31],
    ];
    const items = got.map(([ingredient, g]) => {
      const row = pancakes.items.findIndex((t) => t.ingredient === ingredient);
      return row < 0 ? { ingredient, grams: g } : { ingredient, grams: g, templateRow: row };
    });
    const user = setItems(start, "breakfast", items);
    expect(realistic(user).pass).toBe(false);
    const day = balanceDay(user, MEALS, TABLE);
    expect(realistic(day).detail).toBe("ok");
    expect(failing(day)).toEqual([]);
    const powder = grams(day, "vegan-protein-vanilla");
    expect(powder).toBeLessThanOrEqual(70);
    expect(grams(day, "yogurt-whole-plain")).toBeGreaterThanOrEqual(4 * powder);
    expect(grams(day, "pancakes-whole-wheat-homemade")).toBeGreaterThanOrEqual(120);
  });

  it("ships the protein as a shake on the side with tofu, at least one pancake, and every lunch keeps it realistic", () => {
    const rows = pancakes.items.map((i) => i.ingredient);
    expect(rows).toEqual(expect.arrayContaining(["soy-milk-unsweetened", "tofu-firm"]));
    // One pancake is about 60-75 g (the 725 g batch makes 10-12 at 1/3 cup batter); 120 g is more.
    expect(pancakes.items.find((i) => i.ingredient === "pancakes-whole-wheat-homemade")!.min).toBe(
      120,
    );
    for (const l of lunches) {
      const day = choose("lunch", l.id, choose("breakfast", pancakes.id, EMPTY_DAY));
      expect(realistic(day).detail, l.id).toBe("ok");
      const powder = grams(day, "vegan-protein-vanilla");
      expect(powder, l.id).toBeLessThanOrEqual(70);
      expect(grams(day, "soy-milk-unsweetened"), l.id).toBeGreaterThanOrEqual(
        Math.max(240, 5 * powder),
      );
      expect(grams(day, "pancakes-whole-wheat-homemade"), l.id).toBeGreaterThanOrEqual(120);
    }
  });

  it("keeps powder swapped into another template row at 2 scoops (review t1796508584112)", () => {
    // Swap the powder out, then the tofu row (50-250 g) to powder: with haystacks the re-fit
    // took 74 g, held only by the soy milk's 1/5 (372 g), past 2 scoops (70 g).
    const day0 = choose("lunch", "haystacks", choose("breakfast", pancakes.id, EMPTY_DAY));
    const items = at(day0, "breakfast")!.items;
    const powderRow = items.findIndex((p) => p.ingredient === "vegan-protein-vanilla");
    const tofu = items.findIndex((p) => p.ingredient === "tofu-firm");
    const out = swapInDay(day0, true, "breakfast", powderRow, "seitan-homemade", MEALS, TABLE).day;
    const day = swapInDay(out, true, "breakfast", tofu, "vegan-protein-vanilla", MEALS, TABLE).day;
    expect(at(day, "breakfast")!.items[tofu]!.ingredient).toBe("vegan-protein-vanilla");
    expect(grams(day, "vegan-protein-vanilla")).toBeLessThanOrEqual(70);
    expect(realistic(day).detail).toBe("ok");
  });

  it("keeps two powder rows of one meal at 2 scoops together through a re-fit and snapping", () => {
    const bowl = choose("lunch", "pinto-beans-rice", choose("breakfast", "yogurt-bowl", EMPTY_DAY));
    const added = setItems(bowl, "breakfast", [
      ...at(bowl, "breakfast")!.items,
      { ingredient: "vegan-protein-vanilla", grams: 60 },
    ]);
    const total = (day: Day) =>
      at(day, "breakfast")!
        .items.filter((p) => p.ingredient === "vegan-protein-vanilla")
        .reduce((g, p) => g + p.grams, 0);
    expect(total(added)).toBeGreaterThan(70);
    const fitted = balanceDay(added, MEALS, TABLE);
    for (const day of [fitted, snapDay(fitted, MEALS, TABLE).day]) {
      expect(total(day)).toBeLessThanOrEqual(70);
      expect(evaluateDay(day, MEALS, TABLE).meals.breakfast!.realism.problems).toEqual([]);
    }
  });

  it("moves the powder between the shake and yogurt by a swap, realistic both ways", () => {
    const soy = at(start, "breakfast")!.items.findIndex(
      (p) => p.ingredient === "soy-milk-unsweetened",
    );
    const yogurt = swapInDay(start, true, "breakfast", soy, "yogurt-whole-plain", MEALS, TABLE).day;
    expect(realistic(yogurt).detail).toBe("ok");
    expect(failing(yogurt)).toEqual([]);
    expect(grams(yogurt, "yogurt-whole-plain")).toBeGreaterThanOrEqual(
      4 * grams(yogurt, "vegan-protein-vanilla"),
    );
    const back = swapInDay(
      yogurt,
      true,
      "breakfast",
      soy,
      "soy-milk-unsweetened",
      MEALS,
      TABLE,
    ).day;
    expect(realistic(back).detail).toBe("ok");
    expect(grams(back, "soy-milk-unsweetened")).toBeGreaterThanOrEqual(240);
  });
});

describe("a second vegetable (2026-12-06)", () => {
  it("lets the lunches broccoli was the only vegetable of make 40 g fiber or a pound around the locked eggs", () => {
    // User: "add a vegetable to those lunches"; broccoli stays at most 200 g.
    const eggs = lock(choose("breakfast", "scrambled-eggs", EMPTY_DAY), "breakfast");
    for (const l of [
      "black-beans-rice",
      "seitan-steaks-rice",
      "salmon-garlic-dill",
      "baked-chicken-breast",
    ]) {
      const vegetables = meal(l).items.filter(
        (i) => TABLE.get(i.ingredient)!.group === "vegetable",
      );
      expect(vegetables.length, l).toBeGreaterThanOrEqual(2);
      const day = choose("lunch", l, eggs);
      const fiber = evaluateDay(day, MEALS, TABLE).checks.find((c) => c.id === "fiber-veg")!;
      expect(fiber.pass, `${l}: ${fiber.detail}`).toBe(true);
      expect(realistic(day).detail, l).toBe("ok");
    }
  });
});

describe("vegetables swapped into a meal (2026-12-06)", () => {
  it("keeps steamed broccoli swapped in for the pinto lunch's zucchini at 200 g at most, the day realistic", () => {
    // The user swapped 400 g zucchini for broccoli and had to type 200 g by hand: the row demanded
    // 400-1200 g, and the hand edit left the lunch at 39% of the day, unbalanced.
    for (const b of breakfasts) {
      const start = choose("lunch", "pinto-beans-rice", choose("breakfast", b.id, EMPTY_DAY));
      const zucchini = at(start, "lunch")!.items.findIndex((p) => p.ingredient === "zucchini");
      const day = swapInDay(start, true, "lunch", zucchini, "broccoli-boiled", MEALS, TABLE).day;
      const broccoli = at(day, "lunch")!.items[zucchini]!;
      expect(broccoli.ingredient, b.id).toBe("broccoli-boiled");
      expect(broccoli.grams, b.id).toBeLessThanOrEqual(200);
      expect(realistic(day).detail, b.id).toBe("ok");
    }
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

  it("caps the day at 1770 kcal (2026-12-22)", () => {
    const day = generateDay(EMPTY_DAY, MEALS, TABLE);
    const kcal = (d: Day) => evaluateDay(d, MEALS, TABLE).checks.find((c) => c.id === "kcal")!;
    expect(kcal(day).pass).toBe(true);
    // Olive oil on the lunch until the day is at 1785 kcal: over 1770, under the old 1800.
    const oil = TABLE.get("olive-oil-ev")!.per100g.kcal / 100;
    const extra = (1785 - evaluateDay(day, MEALS, TABLE).totals.kcal) / oil;
    const over = setItems(day, "lunch", [
      ...at(day, "lunch")!.items,
      { ingredient: "olive-oil-ev", grams: extra },
    ]);
    expect(kcal(over)).toMatchObject({ label: "1750-1770 kcal", pass: false, detail: "1785 kcal" });
  });

  it("an empty day misses its meals and kcal", () => {
    const ids = failing(EMPTY_DAY).map((f) => f.split(":")[0]);
    expect(ids).toEqual(expect.arrayContaining(["meals", "kcal"]));
  });

  it("keeps the eggs the user picks, up to 6, through a re-fit: never flagged nor clamped (2026-12-06)", () => {
    const day = choose("breakfast", "scrambled-eggs", EMPTY_DAY);
    for (const eggs of [4, 6]) {
      const picked = setItems(
        day,
        "breakfast",
        at(day, "breakfast")!.items.map((p) =>
          p.ingredient === "egg" ? { ...p, grams: eggs * 50 } : p,
        ),
      );
      const fitted = balanceDay(picked, MEALS, TABLE);
      const egg = at(fitted, "breakfast")!.items.find((p) => p.ingredient === "egg");
      expect(egg?.grams, `${eggs} eggs`).toBe(eggs * 50);
      const { checks, meals } = evaluateDay(fitted, MEALS, TABLE);
      expect(checks.map((c) => c.id)).not.toContain("eggs");
      expect(meals.breakfast!.realism.problems.map((p) => p.detail).join()).not.toMatch(/egg/i);
    }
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

describe("an ingredient locked (2026-12-06)", () => {
  // User: "Add the option to lock an ingredient, so that when you say balance, it doesn't adjust
  // that ingredient amount."
  const start = choose(
    "lunch",
    "black-beans-rice",
    choose("breakfast", "overnight-oats", EMPTY_DAY),
  );
  /** The day with one lunch row set by hand and locked. */
  const lockedAt = (ingredient: string, grams: number) =>
    setItems(
      start,
      "lunch",
      at(start, "lunch")!.items.map((p) =>
        p.ingredient === ingredient ? { ...p, grams, locked: true } : p,
      ),
    );
  const grams = (day: Day, slot: Slot, ingredient: string) =>
    at(day, slot)!.items.find((p) => p.ingredient === ingredient)?.grams;

  it("keeps its grams through a re-fit and snapping, the rest of the day fits around it", () => {
    const day = lockedAt("seitan-homemade", 203);
    const fitted = balanceDay(day, MEALS, TABLE);
    expect(grams(fitted, "lunch", "seitan-homemade")).toBe(203);
    expect(at(fitted, "lunch")!.items.find((p) => p.ingredient === "seitan-homemade")?.locked).toBe(
      true,
    );
    expect(at(fitted, "lunch")!.items).not.toEqual(at(day, "lunch")!.items);
    expect(grams(snapDay(fitted, MEALS, TABLE).day, "lunch", "seitan-homemade")).toBe(203);
  });

  it("is never changed, removed or swapped by a suggestion", () => {
    const day = lockedAt("olive-oil-ev", 60);
    const index = at(day, "lunch")!.items.findIndex((p) => p.ingredient === "olive-oil-ev");
    const suggestions = fixDay(day, MEALS, TABLE)?.suggestions ?? [];
    expect(suggestions.length).toBeGreaterThan(0);
    for (const s of suggestions) {
      const at = "index" in s.fix ? s.fix.index : -1;
      expect(s.fix.slot === "lunch" && at === index, s.fix.kind).toBe(false);
      expect(grams(s.day, "lunch", "olive-oil-ev")).toBe(60);
    }
  });

  it("stays where the user put it when that makes the meal unrealistic, and says so", () => {
    const day = balanceDay(lockedAt("olive-oil-ev", 150), MEALS, TABLE);
    expect(grams(day, "lunch", "olive-oil-ev")).toBe(150);
    expect(
      evaluateDay(day, MEALS, TABLE).meals.lunch!.realism.problems.map((p) => p.rule),
    ).toContain("row");
  });

  it("counts locked walnuts as placed, puts the rest in another meal, never a second row beside them", () => {
    const day = setItems(
      start,
      "breakfast",
      at(start, "breakfast")!.items.map((p) =>
        p.ingredient === "walnuts" ? { ...p, grams: 20, locked: true } : p,
      ),
    );
    const fitted = balanceDay(day, MEALS, TABLE);
    const walnuts = at(fitted, "breakfast")!.items.filter((p) => p.ingredient === "walnuts");
    expect(walnuts.map((p) => p.grams)).toEqual([20]);
    // The rest of the 1/4 cup goes to the other meal (review t1796606828709).
    expect(grams(fitted, "lunch", "walnuts")).toBe(9);
    expect(evaluateDay(fitted, MEALS, TABLE).checks.find((c) => c.id === "walnuts")!.pass).toBe(
      true,
    );
  });

  it("is set and taken off one row at a time, its grams as they are", () => {
    const locked = setRowLocked(start, "lunch", 0, true);
    expect(at(locked, "lunch")!.items[0]).toEqual({
      ...at(start, "lunch")!.items[0],
      locked: true,
    });
    expect(at(setRowLocked(locked, "lunch", 0, false), "lunch")!.items).toEqual(
      at(start, "lunch")!.items,
    );
  });

  it("is undone by a new day, which starts unlocked (meal locks stay)", () => {
    // User: "The locking can be undone when you say new day."
    const day = lock(lockedAt("seitan-homemade", 203), "lunch");
    const next = newDay(day, MEALS, TABLE);
    expect(at(next, "lunch")!.locked).toBe(true);
    for (const slot of ["breakfast", "lunch"] as const)
      expect(
        at(next, slot)!.items.some((p) => p.locked),
        slot,
      ).toBe(false);
  });
});
