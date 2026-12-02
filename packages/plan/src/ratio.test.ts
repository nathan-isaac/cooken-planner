import { describe, expect, it } from "vite-plus/test";
import {
  balanceDay,
  chooseMeal,
  EMPTY_DAY,
  linkMeal,
  mealIn,
  MEALS,
  owners,
  snapDay,
  swapInDay,
  swapSuggestions,
  TABLE,
  withTemplate,
  type Day,
  type Slot,
} from "./index.ts";

/**
 * The user's rice rule (2026-12-01): in a meal with both, cooked rice weighs
 * 1/4 to 1/3 of the cooked beans (any legume). Stated here on its own, by
 * food, so the planner's data cannot quietly change it.
 */
const isRice = (id: string) => {
  const ing = TABLE.get(id)!;
  return ing.group === "grain" && /\brice\b/i.test(ing.name);
};
const isLegume = (id: string) => TABLE.get(id)!.group === "legume";

/** Every meal of the day that breaks the rule, as "meal: rice / beans". */
function offBand(day: Day): string[] {
  return owners(day).flatMap(({ meal }) => {
    const sum = (f: (id: string) => boolean) =>
      meal.items.filter((p) => f(p.ingredient)).reduce((g, p) => g + p.grams, 0);
    const rice = sum(isRice);
    const beans = sum(isLegume);
    if (!rice || !beans) return [];
    const inBand = rice >= beans / 4 - 1e-9 && rice <= beans / 3 + 1e-9;
    return inBand ? [] : [`${meal.template}: ${rice} g rice / ${beans} g beans`];
  });
}

const template = (id: string) => MEALS.find((t) => t.id === id)!;
const breakfasts = MEALS.filter((t) => t.slot === "breakfast");
const lunches = MEALS.filter((t) => t.slot === "lunch");
const balance = (day: Day) => balanceDay(day, MEALS, TABLE);
const pair = (b: string, l: string) =>
  balance(withTemplate(withTemplate(EMPTY_DAY, "breakfast", template(b)), "lunch", template(l)));

describe("the rice rule", () => {
  it("holds in every fitted and snapped day: any pair, breakfast or lunch eaten twice", () => {
    const off: string[] = [];
    for (const b of breakfasts)
      for (const l of lunches) {
        const day = pair(b.id, l.id);
        const days = {
          fitted: day,
          "breakfast twice": balance(linkMeal(day, "extra", "breakfast")),
          "lunch twice": balance(linkMeal(day, "extra", "lunch")),
        };
        for (const [kind, d] of Object.entries(days))
          for (const [how, result] of [
            ["fitted", d],
            ["snapped", snapDay(d, MEALS, TABLE).day],
          ] as const)
            off.push(...offBand(result).map((m) => `${b.id} + ${l.id}, ${kind}, ${how}: ${m}`));
      }
    expect(off).toEqual([]);
  });

  it("holds after every suggested swap, and after swapping in rice or beans, re-fitted or not", () => {
    const rice = [...TABLE.values()].filter((i) => isRice(i.id)).map((i) => i.id);
    const beans = [...TABLE.values()].filter((i) => isLegume(i.id)).map((i) => i.id);
    const off: string[] = [];
    for (const t of MEALS) {
      const day = chooseMeal(t.slot, t, EMPTY_DAY, MEALS, TABLE);
      for (const slot of ["breakfast", "lunch"] as Slot[]) {
        const meal = mealIn(day, slot)!;
        meal.items.forEach((p, index) => {
          const suggested = swapSuggestions(meal, index, MEALS, TABLE).map((s) => s.ingredient.id);
          const direct = isRice(p.ingredient) || TABLE.get(p.ingredient)!.group === "grain";
          const to = [
            ...suggested,
            ...(direct ? rice : []),
            ...(isLegume(p.ingredient) ? beans : []),
          ];
          for (const id of new Set(to))
            for (const fitted of [false, true]) {
              const swapped = swapInDay(day, fitted, slot, index, id, MEALS, TABLE).day;
              const where = `${t.id}: ${slot} ${p.ingredient} -> ${id}${fitted ? ", re-fitted" : ""}`;
              off.push(...offBand(swapped).map((m) => `${where}: ${m}`));
            }
        });
      }
    }
    expect(off).toEqual([]);
  });
});
