import { mealIn, setItems, templatesOf, type Day } from "./day.ts";
import type { Meal, MealTemplate, Slot } from "./fit.ts";
import { balanceDay } from "./generate.ts";
import { macroGroup } from "./groups.ts";
import {
  countOf,
  neverScaled,
  plausible,
  ratioRange,
  roleOf,
  rowSpec,
  wholeGrams,
} from "./realism.ts";
import {
  ATWATER,
  lookup,
  type Ingredient,
  type IngredientTable,
  type Portion,
} from "./nutrition.ts";

export interface SwapMatch {
  ingredient: Ingredient;
  /** Grams of the new ingredient that do the row's job (see matchSwap), within its bounds. */
  grams: number;
  /** kcal of the new amount minus kcal of the old row. */
  kcalChange: number;
}

/** Below this share of its kcal, a macro is a trace and matching on it would mean absurd amounts. */
const MIN_MACRO_SHARE = 0.25;

/**
 * Grams of `to` with the same main macro (protein, carbs or fat) as the row; a
 * seasoning row keeps its grams. When that macro is only a trace in `to` (under
 * a quarter of its kcal), the kcal are matched instead.
 */
function sameMacro(from: Portion, to: Ingredient, table: IngredientTable): number {
  const old = lookup(table, from.ingredient);
  const main = macroGroup(old);
  if (main === "seasoning") return from.grams;
  const p = to.per100g;
  const energy = p.protein * 4 + p.carbs * 4 + p.fat * 9;
  const share = energy > 0 ? (p[main] * ATWATER[main]) / energy : 0;
  if (share >= MIN_MACRO_SHARE) return (from.grams * old.per100g[main]) / p[main];
  return p.kcal > 0 ? (old.per100g.kcal * from.grams) / p.kcal : from.grams;
}

/** The meal with one row swapped for some grams of another ingredient, in the same place (and template row). */
function swapped(meal: Meal, index: number, ingredient: string, grams: number): Meal {
  const items = meal.items.map((p, i) => (i === index ? { ...p, ingredient, grams } : p));
  return { ...meal, items };
}

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));

/** Whole grams of `to` in the row nearest `grams` that keep the meal's ratios (rice to beans), if any do. */
function withinRatios(
  meal: Meal,
  index: number,
  to: Ingredient,
  grams: number,
  table: IngredientTable,
): number {
  const band = ratioRange(swapped(meal, index, to.id, grams).items, index, table);
  const min = Math.ceil(band.min - 1e-9);
  const max = Math.floor(band.max + 1e-9);
  return min <= max ? clamp(Math.round(grams), min, max) : Math.round(grams);
}

/**
 * Swap a meal's row for another ingredient at the amount that does the row's
 * job. While `to` can fill the row's role, it keeps the row's bounds and its
 * match: the same grams for a liquid, a vegetable or a seasoning (liquid for
 * liquid at the same volume), else the same main macro. Otherwise `to` matches
 * the row's main macro within its own role's bounds. Within those bounds, as
 * close as it gets to keeping the meal's ratios (rice at 1/4 to 1/3 of the
 * beans). Never 0 g, and a food that comes whole (eggs, tortillas) in whole pieces
 * within its own count.
 */
export function matchSwap(
  meal: Meal,
  index: number,
  to: Ingredient,
  templates: readonly MealTemplate[],
  table: IngredientTable,
): SwapMatch {
  const from = meal.items[index];
  if (!from) throw new Error(`no row ${index} in ${meal.name}`);
  const template = templates.find((t) => t.id === meal.template);
  const { role, match, bounds } = rowSpec({ ...from, ingredient: to.id }, template, table);
  const sameJob = role === rowSpec(from, template, table).role;
  const raw = sameJob && match === "grams" ? from.grams : sameMacro(from, to, table);
  const lo = Math.max(1, bounds?.min ?? 1);
  const count = countOf(to);
  const grams = count
    ? wholeGrams(count, raw)
    : clamp(withinRatios(meal, index, to, raw, table), lo, bounds?.max ?? Infinity);
  const oldKcal = (lookup(table, from.ingredient).per100g.kcal * from.grams) / 100;
  return { ingredient: to, grams, kcalChange: (to.per100g.kcal * grams) / 100 - oldKcal };
}

/** How far a match's amount is from the row's, as a ratio either way (1 = same grams). */
const amountGap = (m: SwapMatch, from: Portion) =>
  Math.abs(Math.log(Math.max(m.grams, 1) / Math.max(from.grams, 1)));

/**
 * Ingredients that can do the row's job (its role), matched. Never one already
 * in the meal, an egg or the walnuts, one the row's bounds would cut short of
 * the row's macro (halibut for a shake's protein powder, held at the row's cap),
 * or one that would break a realism rule the meal passes now. Same kind of food first (other grains for quinoa), then
 * the amount closest to the row's.
 */
export function swapSuggestions(
  meal: Meal,
  index: number,
  templates: readonly MealTemplate[],
  table: IngredientTable,
  limit = 8,
): SwapMatch[] {
  const from = meal.items[index];
  if (!from) return [];
  const old = lookup(table, from.ingredient);
  const template = templates.find((t) => t.id === meal.template);
  const { role } = rowSpec(from, template, table);
  const here = new Set(meal.items.map((p) => p.ingredient));
  const passing = new Set(plausible(meal, templates, table).problems.map((p) => p.rule));
  const keeps = (m: SwapMatch) =>
    plausible(swapped(meal, index, m.ingredient.id, m.grams), templates, table).problems.every(
      (p) => passing.has(p.rule),
    );
  const kind = (m: SwapMatch) => (m.ingredient.group === old.group ? 0 : 1);
  /** Matching the row's macro would take more than the row's bounds allow. */
  const cutShort = (m: SwapMatch) => {
    const { match, bounds } = rowSpec({ ...from, ingredient: m.ingredient.id }, template, table);
    return (
      match === "macro" &&
      bounds !== undefined &&
      sameMacro(from, m.ingredient, table) > bounds.max + 0.5
    );
  };
  return [...table.values()]
    .filter((i) => !here.has(i.id) && !i.recipeOnly && !neverScaled(i) && roleOf(i) === role)
    .map((i) => matchSwap(meal, index, i, templates, table))
    .filter((m) => !cutShort(m))
    .filter(keeps)
    .sort(
      (a, b) =>
        kind(a) - kind(b) ||
        amountGap(a, from) - amountGap(b, from) ||
        a.ingredient.name.localeCompare(b.ingredient.name),
    )
    .slice(0, limit);
}

export interface DaySwap {
  day: Day;
  /** Whether the rest of the day was re-fitted after the swap. */
  refitted: boolean;
}

/**
 * Swap one ingredient row in a planned day (for a linked copy, in the meal it
 * copies). The new ingredient takes the row's place at its matched amount. The
 * day is re-fitted only when that meal is unlocked and the day was auto-fitted
 * before (no hand edits since), so hand edits and locked meals are never
 * overwritten.
 */
export function swapInDay(
  day: Day,
  fitted: boolean,
  slot: Slot,
  index: number,
  to: string,
  templates: readonly MealTemplate[],
  table: IngredientTable,
): DaySwap {
  const meal = mealIn(day, slot);
  if (!meal?.items[index]) return { day, refitted: false };
  const known = templatesOf(day, templates);
  const match = matchSwap(meal, index, lookup(table, to), known, table);
  const next = setItems(day, slot, swapped(meal, index, to, match.grams).items);
  const refit = fitted && !meal.locked;
  return { day: refit ? balanceDay(next, templates, table) : next, refitted: refit };
}
