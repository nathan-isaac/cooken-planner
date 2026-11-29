import { balanceDay, type DayPlan, type Locks } from "./day.ts";
import type { Meal, MealTemplate, Slot } from "./fit.ts";
import { macroGroup } from "./groups.ts";
import { lookup, type Ingredient, type IngredientTable, type Portion } from "./nutrition.ts";

export interface SwapMatch {
  ingredient: Ingredient;
  /** Grams of the new ingredient that keep the row's main macro the same. */
  grams: number;
  /** kcal of the new amount minus kcal of the old row. */
  kcalChange: number;
}

/** Below this share of its kcal, a macro is a trace and matching on it would mean absurd amounts. */
const MIN_MACRO_SHARE = 0.25;
const ATWATER = { protein: 4, carbs: 4, fat: 9 } as const;

/**
 * Swap a row for another ingredient at a matched amount: the same grams of the
 * row's main macro (protein, carbs or fat). A seasoning row keeps its grams.
 * When that macro is only a trace in the new ingredient (under a quarter of its
 * kcal), the kcal are matched instead.
 */
export function matchSwap(from: Portion, to: Ingredient, table: IngredientTable): SwapMatch {
  const old = lookup(table, from.ingredient);
  const main = macroGroup(old);
  const oldKcal = (old.per100g.kcal * from.grams) / 100;
  let grams = from.grams;
  if (main !== "seasoning") {
    const p = to.per100g;
    const energy = p.protein * 4 + p.carbs * 4 + p.fat * 9;
    const share = energy > 0 ? (p[main] * ATWATER[main]) / energy : 0;
    if (share >= MIN_MACRO_SHARE) grams = (from.grams * old.per100g[main]) / p[main];
    else if (p.kcal > 0) grams = (oldKcal * 100) / p.kcal;
  }
  const rounded = Math.round(grams);
  return {
    ingredient: to,
    grams: rounded,
    kcalChange: (to.per100g.kcal * rounded) / 100 - oldKcal,
  };
}

/** How far a match's amount is from the row's, as a ratio either way (1 = same grams). */
const amountGap = (m: SwapMatch, from: Portion) =>
  Math.abs(Math.log(Math.max(m.grams, 1) / Math.max(from.grams, 1)));

/**
 * Other ingredients from the row's macro group, matched. Same kind of food first
 * (other grains for quinoa), then the rest; within each, the amount closest to
 * the row's first.
 */
export function swapSuggestions(from: Portion, table: IngredientTable, limit = 8): SwapMatch[] {
  const old = lookup(table, from.ingredient);
  const group = macroGroup(old);
  const kind = (m: SwapMatch) => (m.ingredient.group === old.group ? 0 : 1);
  return [...table.values()]
    .filter((i) => i.id !== from.ingredient && macroGroup(i) === group)
    .map((i) => matchSwap(from, i, table))
    .sort(
      (a, b) =>
        kind(a) - kind(b) ||
        amountGap(a, from) - amountGap(b, from) ||
        a.ingredient.name.localeCompare(b.ingredient.name),
    )
    .slice(0, limit);
}

/** The meal with one row swapped for another ingredient at its matched amount, in the same place. */
export function swapIngredient(
  meal: Meal,
  index: number,
  to: string,
  table: IngredientTable,
): Meal {
  const from = meal.items[index];
  if (!from) return meal;
  const { grams } = matchSwap(from, lookup(table, to), table);
  return {
    ...meal,
    items: meal.items.map((p, i) => (i === index ? { ingredient: to, grams } : p)),
  };
}

export interface DaySwap {
  plan: DayPlan;
  /** Whether the rest of the day was re-fitted after the swap. */
  refitted: boolean;
}

/**
 * Swap one ingredient row in a planned day. The new ingredient takes the row's
 * place at its matched amount. The day is re-fitted only when that meal is
 * unlocked and the day was auto-fitted before (no hand edits since), so hand
 * edits and locked meals are never overwritten.
 */
export function swapInDay(
  plan: DayPlan,
  locks: Locks,
  fitted: boolean,
  slot: Slot,
  index: number,
  to: string,
  templates: readonly MealTemplate[],
  table: IngredientTable,
): DaySwap {
  const meal = plan[slot];
  if (!meal) return { plan, refitted: false };
  const swapped: DayPlan = { ...plan, [slot]: swapIngredient(meal, index, to, table) };
  const refit = fitted && !locks[slot];
  return { plan: refit ? balanceDay(swapped, locks, templates, table) : swapped, refitted: refit };
}
