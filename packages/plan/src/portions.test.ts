import { describe, expect, it } from "vite-plus/test";
import {
  balanceDay,
  batchedSlots,
  EMPTY_DAY,
  evaluateDay,
  fitItems,
  household,
  linkMeal,
  mealIn,
  MEALS,
  owners,
  ratioRange,
  rowSpec,
  setLocked,
  snapDay,
  TABLE,
  unlinkMeal,
  withTemplate,
  type Day,
} from "./index.ts";

const breakfasts = MEALS.filter((t) => t.slot === "breakfast");
const lunches = MEALS.filter((t) => t.slot === "lunch");
const template = (id: string) => MEALS.find((t) => t.id === id)!;
const pair = (b: string, l: string) =>
  balanceDay(
    withTemplate(withTemplate(EMPTY_DAY, "breakfast", template(b)), "lunch", template(l)),
    MEALS,
    TABLE,
  );
const passing = (day: Day) =>
  evaluateDay(day, MEALS, TABLE)
    .checks.filter((c) => c.pass)
    .map((c) => c.id);
const snap = (day: Day) => snapDay(day, MEALS, TABLE);

/**
 * Rows of the day's unlocked meals that may move (not seasonings) and sit off
 * any portion step, but for one at a bound or at the edge of its meal's ratio
 * band (rice that no step keeps at 1/4 to 1/3 of the beans).
 */
function offStep(day: Day): string[] {
  return owners(day)
    .filter((p) => !p.meal.locked)
    .flatMap(({ meal }) => {
      const t = template(meal.template);
      return fitItems(meal, t, TABLE).flatMap((item, i) => {
        const row = meal.items[i]!;
        if (item.min === item.max || rowSpec(row, t, TABLE).role === "flavour") return [];
        const onStep = household(row, TABLE) !== null || row.grams % 10 === 0;
        const band = ratioRange(meal.items, i, TABLE);
        const edges = [item.min, item.max, Math.ceil(band.min), Math.floor(band.max)];
        const atEdge = edges.some((g) => row.grams === Math.round(g));
        return onStep || atEdge ? [] : [`${meal.slot}: ${row.ingredient} ${row.grams} g`];
      });
    });
}

describe("household amounts", () => {
  it("names grams on a unit's step, else nothing", () => {
    const at = (ingredient: string, grams: number) => household({ ingredient, grams }, TABLE);
    expect(at("soy-milk-unsweetened", 304)).toEqual({ amount: 1.25, unit: "cup" });
    expect(at("vegan-protein-vanilla", 53)).toEqual({ amount: 1.5, unit: "serving" });
    expect(at("egg", 150)).toEqual({ amount: 3, unit: "egg" });
    expect(at("walnuts", 29)).toEqual({ amount: 0.25, unit: "cup" });
    expect(at("olive-oil-ev", 20)).toEqual({ amount: 1.5, unit: "tbsp" });
    expect(at("olive-oil-ev", 23)).toBeNull();
    expect(at("brown-rice-cooked", 126)).toEqual({ amount: 0.625, unit: "cup" });
    expect(at("brown-rice-cooked", 75)).toBeNull();
    expect(at("broccoli-boiled", 300)).toBeNull();
  });
});

describe("snapping a day to household portions", () => {
  /** Snaps each day, checks what must hold, and counts the days that snapped. */
  function sweep(days: { day: Day; where: string }[]): number {
    let snapped = 0;
    for (const { day, where } of days) {
      const result = snap(day);
      expect(passing(result.day), where).toEqual(expect.arrayContaining(passing(day)));
      if (!result.snapped) {
        expect(result.day, where).toBe(day);
        continue;
      }
      snapped++;
      // Every movable row on a portion step, but the one that closes the gap.
      expect(offStep(result.day).length, where).toBeLessThanOrEqual(1);
      expect(mealIn(result.day, "extra"), where).toBe(
        mealIn(day, "extra") && mealIn(result.day, "breakfast"),
      );
    }
    return snapped;
  }
  const pairs = breakfasts.flatMap((b) => lunches.map((l) => ({ b: b.id, l: l.id })));

  it("keeps every check the fitted day passes, for every pair, and snaps nearly all of them", () => {
    const snapped = sweep(pairs.map(({ b, l }) => ({ day: pair(b, l), where: `${b} + ${l}` })));
    // 2026-11-30: 224 of 231 pairs snap; the other 7 keep their fitted grams.
    // 2026-12-01, seitan weighed (less dense, so bigger rows near the plate cap): 222;
    // with 1/8 cup steps and oil in 1/2 tbsp: 229.
    expect(snapped).toBeGreaterThanOrEqual(229);
  });

  it("snaps a meal eaten twice once, for both copies, when one closing row can make up for it", () => {
    const days = pairs.map(({ b, l }) => ({
      day: balanceDay(linkMeal(pair(b, l), "extra", "breakfast"), MEALS, TABLE),
      where: `${b} twice + ${l}`,
    }));
    // 2026-11-30: 157 of 231; each step of a meal eaten twice counts twice (two shakes: never).
    // 2026-12-01, seitan weighed: 152; with 1/8 cup steps and oil in 1/2 tbsp: 177;
    // overnight oats as a normal bowl (the user's call): 172.
    expect(sweep(days)).toBeGreaterThanOrEqual(172);
  });

  it("keeps a lunch eaten twice (one batch) in exact grams and still snaps the rest of the day", () => {
    let snapped = 0;
    for (const { b, l } of pairs) {
      const day = balanceDay(linkMeal(pair(b, l), "extra", "lunch"), MEALS, TABLE);
      const where = `${b} + ${l} twice`;
      const result = snap(day);
      expect(passing(result.day), where).toEqual(expect.arrayContaining(passing(day)));
      expect(mealIn(result.day, "lunch"), where).toEqual(mealIn(day, "lunch"));
      if (!result.snapped) continue;
      snapped++;
      const breakfast = offStep(result.day).filter((row) => row.startsWith("breakfast"));
      expect(breakfast.length, where).toBeLessThanOrEqual(1);
    }
    // 2026-12-01: 176 of 231 (107 when the lunch was snapped too); the breakfast closes alone.
    // With 1/8 cup steps and oil in 1/2 tbsp: 198; overnight oats as a normal bowl and
    // noodle soup with at least 60 g noodles (the user's calls): 192.
    expect(snapped).toBeGreaterThanOrEqual(192);
    const unlinked = unlinkMeal(
      balanceDay(linkMeal(pair("overnight-oats", "haystacks"), "extra", "lunch"), MEALS, TABLE),
      "extra",
    );
    const result = snap(unlinked);
    for (const slot of ["lunch", "extra"] as const)
      expect(mealIn(result.day, slot)).toEqual(mealIn(unlinked, slot));
  });

  it("names the slots eating a lunch cooked as one batch: a lunch eaten twice, linked or not", () => {
    const day = pair("overnight-oats", "haystacks");
    const lunchTwice = linkMeal(day, "extra", "lunch");
    expect(batchedSlots(day, MEALS)).toEqual([]);
    expect(batchedSlots(lunchTwice, MEALS)).toEqual(["lunch", "extra"]);
    expect(batchedSlots(unlinkMeal(lunchTwice, "extra"), MEALS)).toEqual(["lunch", "extra"]);
    expect(batchedSlots(linkMeal(day, "extra", "breakfast"), MEALS)).toEqual([]);
  });

  it("leaves locked meals, eggs and walnuts as they are", () => {
    const day = setLocked(pair("scrambled-eggs", "haystacks"), "lunch", true);
    const result = snap(day);
    expect(mealIn(result.day, "lunch")).toEqual(mealIn(day, "lunch"));
    const grams = (d: Day, id: string) =>
      mealIn(d, "breakfast")!.items.find((p) => p.ingredient === id)?.grams;
    for (const id of ["egg", "walnuts"]) expect(grams(result.day, id)).toBe(grams(day, id));
    expect(snap(setLocked(day, "breakfast", true))).toEqual({
      day: setLocked(day, "breakfast", true),
      snapped: true,
    });
  });
});
