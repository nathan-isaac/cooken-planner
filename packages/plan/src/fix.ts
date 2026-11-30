import { evaluateDay, type Check, type DayPlan, type Locks } from "./day.ts";
import { fitItems, SLOTS, type Meal, type MealTemplate, type Slot } from "./fit.ts";
import { macroGroup } from "./groups.ts";
import {
  lookup,
  macroSplit,
  type IngredientTable,
  type MacroSplit,
  type Nutrients,
} from "./nutrition.ts";
import { swapSuggestions } from "./swap.ts";
import { TARGETS } from "./targets.ts";

const MACROS = ["protein", "carbs", "fat"] as const;
type Macro = (typeof MACROS)[number];
const KCAL_PER_GRAM: Record<Macro, number> = { protein: 4, carbs: 4, fat: 9 };

export interface MacroGap {
  macro: Macro;
  grams: number;
  /** Grams that would give the target share at the day's kcal (held inside the kcal range). */
  target: number;
  /** target - grams: positive means add this much. */
  delta: number;
  share: number;
  off: boolean;
}

export interface DayGap {
  /** kcal to add (positive) or take off (negative) to reach the range; 0 inside it. */
  kcal: { value: number; delta: number; off: boolean };
  macros: MacroGap[];
  off: boolean;
}

/** How far the day's totals are from the kcal range and the macro split. */
export function dayGap(totals: Nutrients): DayGap {
  const { min, max } = TARGETS.kcal;
  const k = totals.kcal;
  const kcalDelta = k < min ? min - k : k > max ? max - k : 0;
  const basis = Math.min(max, Math.max(min, k));
  const split = macroSplit(totals);
  const macros = MACROS.map((macro) => {
    const target = (TARGETS.macros[macro] * basis) / KCAL_PER_GRAM[macro];
    const off = Math.abs(split[macro] - TARGETS.macros[macro]) > TARGETS.macroTolerance;
    return {
      macro,
      grams: totals[macro],
      target,
      delta: target - totals[macro],
      share: split[macro],
      off,
    };
  });
  const kcalOff = kcalDelta !== 0;
  return {
    kcal: { value: k, delta: kcalDelta, off: kcalOff },
    macros,
    off: kcalOff || macros.some((m) => m.off),
  };
}

/**
 * How far outside the targets the totals are: 0 when kcal and every macro
 * share are within tolerance. One unit is half the kcal range (25 kcal) or
 * one tolerance (2 points) past the edge, squared and summed.
 */
function badness(totals: Nutrients): number {
  const { min, max } = TARGETS.kcal;
  const half = (max - min) / 2;
  const k = totals.kcal;
  const kcalOut = (k < min ? min - k : k > max ? k - max : 0) / half;
  const split = macroSplit(totals);
  const tol = TARGETS.macroTolerance;
  let total = kcalOut * kcalOut;
  for (const m of MACROS) {
    const out = Math.max(0, Math.abs(split[m] - TARGETS.macros[m]) - tol) / tol;
    total += out * out;
  }
  return total;
}

export type Fix =
  | { kind: "adjust"; slot: Slot; index: number; ingredient: string; from: number; to: number }
  | { kind: "remove"; slot: Slot; index: number; ingredient: string; from: number }
  | { kind: "add"; slot: Slot; ingredient: string; to: number }
  | {
      kind: "swap";
      slot: Slot;
      index: number;
      ingredient: string;
      from: number;
      replacement: string;
      to: number;
    };

export interface Suggestion {
  fix: Fix;
  /** The day with the change made. */
  plan: DayPlan;
  totals: Nutrients;
  split: MacroSplit;
  /** kcal and the macro split are both on target afterwards. */
  fixes: boolean;
  /** How big the change is, in kcal moved (plus a little for adding or swapping a food). */
  size: number;
}

/** A structural change is a bigger ask than moving grams; this many kcal bigger. */
const KIND_COST: Record<Fix["kind"], number> = { adjust: 0, remove: 0, add: 20, swap: 40 };
/** At most this many suggestions of one kind, so the list shows real alternatives. */
const PER_KIND = 3;
/** Largest amount an add may suggest. */
const MAX_ADD = 300;

const scale = (n: Nutrients, f: number): Nutrients => ({
  kcal: n.kcal * f,
  protein: n.protein * f,
  carbs: n.carbs * f,
  fat: n.fat * f,
  fiber: n.fiber * f,
});
const plus = (a: Nutrients, b: Nutrients): Nutrients => ({
  kcal: a.kcal + b.kcal,
  protein: a.protein + b.protein,
  carbs: a.carbs + b.carbs,
  fat: a.fat + b.fat,
  fiber: a.fiber + b.fiber,
});

/**
 * The grams in [min, max] that put the day on target closest to `near`, or
 * failing that the grams that come closest to the targets.
 */
function bestGrams(
  base: Nutrients,
  per: Nutrients,
  min: number,
  max: number,
  near: number,
): { grams: number; bad: number } {
  let best = { grams: near, bad: Infinity, dist: Infinity };
  for (let g = Math.ceil(min); g <= Math.floor(max); g++) {
    const bad = badness(plus(base, scale(per, g / 100)));
    const dist = Math.abs(g - near);
    const better = bad === 0 ? best.bad > 0 || dist < best.dist : bad < best.bad;
    if (better) best = { grams: g, bad, dist };
  }
  return best;
}

function withMeal(plan: DayPlan, slot: Slot, items: Meal["items"]): DayPlan {
  const meal = plan[slot];
  return meal ? { ...plan, [slot]: { ...meal, items } } : plan;
}

/** Rows a suggestion may change: not eggs, walnuts or a template's fixed amounts. */
function movable(meal: Meal, template: MealTemplate | undefined, table: IngredientTable) {
  return fitItems(meal, template, table)
    .map((item, index) => ({ ...item, index }))
    .filter((item) => item.min < item.max);
}

/**
 * Single changes that bring the day back to its kcal range and macro split,
 * best first: changes that reach the targets, smallest first, then the ones
 * that come closest. Kinds: adjust a row's grams, remove a row, add a food the
 * user already eats at that meal (from their templates), or swap a row for a
 * suggested food at the matched amount. Locked meals, eggs, walnuts and
 * fixed amounts are left alone, vegetables never go below their recipe
 * amount, and a change may not break any other daily check that passes now.
 * Empty when the day is on target or not fully planned.
 */
export function suggestFixes(
  plan: DayPlan,
  locks: Locks,
  templates: readonly MealTemplate[],
  table: IngredientTable,
  limit = 6,
): Suggestion[] {
  const report = evaluateDay(plan, table);
  if (SLOTS.some((s) => !plan[s]) || !dayGap(report.totals).off) return [];
  const passing = new Set(report.checks.filter((c) => c.pass).map((c) => c.id));
  const others = (checks: Check[]) =>
    checks.every((c) => c.id === "kcal" || c.id === "macros" || !passing.has(c.id) || c.pass);
  const eaten = new Set(templates.flatMap((t) => t.items.map((i) => i.ingredient)));

  const out: Suggestion[] = [];
  const consider = (fix: Fix, next: DayPlan, moved: number) => {
    const after = evaluateDay(next, table);
    if (!others(after.checks)) return;
    out.push({
      fix,
      plan: next,
      totals: after.totals,
      split: after.split,
      fixes: badness(after.totals) === 0,
      size: moved + KIND_COST[fix.kind],
    });
  };

  for (const slot of SLOTS) {
    const meal = plan[slot];
    if (!meal || locks[slot]) continue;
    const template = templates.find((t) => t.id === meal.template);
    for (const item of movable(meal, template, table)) {
      const row = meal.items[item.index]!;
      const ing = lookup(table, row.ingredient);
      if (macroGroup(ing) === "seasoning") continue;
      const per = ing.per100g;
      const without = plus(report.totals, scale(per, -row.grams / 100));
      const kcalOf = (g: number) => (per.kcal * g) / 100;

      const { grams } = bestGrams(without, per, item.min, item.max, row.grams);
      if (grams !== row.grams)
        consider(
          {
            kind: "adjust",
            slot,
            index: item.index,
            ingredient: row.ingredient,
            from: row.grams,
            to: grams,
          },
          withMeal(
            plan,
            slot,
            meal.items.map((p, i) => (i === item.index ? { ...p, grams } : p)),
          ),
          Math.abs(kcalOf(grams - row.grams)),
        );

      if (ing.group !== "vegetable")
        consider(
          { kind: "remove", slot, index: item.index, ingredient: row.ingredient, from: row.grams },
          withMeal(
            plan,
            slot,
            meal.items.filter((_, i) => i !== item.index),
          ),
          kcalOf(row.grams),
        );

      for (const s of swapSuggestions(row, table)) {
        if (!eaten.has(s.ingredient.id)) continue;
        consider(
          {
            kind: "swap",
            slot,
            index: item.index,
            ingredient: row.ingredient,
            from: row.grams,
            replacement: s.ingredient.id,
            to: s.grams,
          },
          withMeal(
            plan,
            slot,
            meal.items.map((p, i) =>
              i === item.index ? { ingredient: s.ingredient.id, grams: s.grams } : p,
            ),
          ),
          Math.abs(s.kcalChange),
        );
      }
    }

    const here = new Set(meal.items.map((p) => p.ingredient));
    const pool = new Set(
      templates.filter((t) => t.slot === slot).flatMap((t) => t.items.map((i) => i.ingredient)),
    );
    for (const id of pool) {
      const ing = lookup(table, id);
      if (here.has(id) || ing.tags?.includes("walnut") || macroGroup(ing) === "seasoning") continue;
      const { grams, bad } = bestGrams(report.totals, ing.per100g, 5, MAX_ADD, 0);
      if (bad >= badness(report.totals)) continue;
      consider(
        { kind: "add", slot, ingredient: id, to: grams },
        withMeal(plan, slot, [...meal.items, { ingredient: id, grams }]),
        (ing.per100g.kcal * grams) / 100,
      );
    }
  }

  const before = badness(report.totals);
  const ranked = out
    .filter((s) => badness(s.totals) < before)
    .sort((a, b) =>
      a.fixes !== b.fixes
        ? a.fixes
          ? -1
          : 1
        : a.fixes
          ? a.size - b.size
          : badness(a.totals) - badness(b.totals) || a.size - b.size,
    );
  const count: Partial<Record<Fix["kind"], number>> = {};
  return ranked
    .filter((s) => (count[s.fix.kind] = (count[s.fix.kind] ?? 0) + 1) <= PER_KIND)
    .slice(0, limit);
}
