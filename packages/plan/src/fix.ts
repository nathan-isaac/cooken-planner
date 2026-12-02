import {
  evaluateDay,
  mealIn,
  owners,
  setItems,
  templatesOf,
  type Check,
  type Day,
  type Planned,
} from "./day.ts";
import {
  fitItems,
  MAIN_SLOTS,
  type FitItem,
  type Meal,
  type MealRow,
  type MealTemplate,
  type Slot,
} from "./fit.ts";
import { macroGroup } from "./groups.ts";
import {
  add,
  ATWATER,
  lookup,
  MACROS,
  macroSplit,
  scale,
  type IngredientTable,
  type MacroSplit,
  type Nutrients,
} from "./nutrition.ts";
import { ratioRange, rowSpec } from "./realism.ts";
import { swapSuggestions } from "./swap.ts";
import { TARGETS } from "./targets.ts";

type Macro = (typeof MACROS)[number];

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

/** kcal to add (positive) or take off (negative) to reach the day's range; 0 inside it. */
function kcalToRange(kcal: number): number {
  const { min, max } = TARGETS.kcal;
  return kcal < min ? min - kcal : kcal > max ? max - kcal : 0;
}

/** How far the day's totals are from the kcal range and the macro split. */
function dayGap(totals: Nutrients): DayGap {
  const k = totals.kcal;
  const kcalDelta = kcalToRange(k);
  const basis = k + kcalDelta;
  const split = macroSplit(totals);
  const macros = MACROS.map((macro) => {
    const target = (TARGETS.macros[macro] * basis) / ATWATER[macro];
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
  const kcalOut = kcalToRange(totals.kcal) / ((max - min) / 2);
  const split = macroSplit(totals);
  const tol = TARGETS.macroTolerance;
  const macroOut = MACROS.map(
    (m) => Math.max(0, Math.abs(split[m] - TARGETS.macros[m]) - tol) / tol,
  );
  return [kcalOut, ...macroOut].reduce((sum, x) => sum + x * x, 0);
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
  /** `slot` is the meal changed; a meal eaten twice changes for every copy. */
  fix: Fix;
  /** The day with the change made. */
  day: Day;
  totals: Nutrients;
  split: MacroSplit;
  /** kcal and the macro split are both on target afterwards. */
  fixes: boolean;
  /** How far off the day still is (0 when it `fixes`). */
  remaining: number;
  /** How big the change is, in kcal moved (plus a little for adding or swapping a food). */
  size: number;
}

/** A structural change is a bigger ask than moving grams; this many kcal bigger. */
const KIND_COST: Record<Fix["kind"], number> = { adjust: 0, remove: 0, add: 20, swap: 40 };
/** How many suggestions to show, and at most how many of one kind (so there are real alternatives). */
const LIMIT = 6;
const PER_KIND = 3;

/**
 * The grams in [min, max] that put the day on target closest to `near`, or
 * failing that the grams that come closest to the targets.
 */
function bestGrams(base: Nutrients, per: Nutrients, min: number, max: number, near: number) {
  let best = { grams: near, bad: Infinity, dist: Infinity };
  for (let g = Math.ceil(min); g <= Math.floor(max); g++) {
    const bad = badness(add(base, scale(per, g / 100)));
    const dist = Math.abs(g - near);
    const better = bad === 0 ? best.bad > 0 || dist < best.dist : bad < best.bad;
    if (better) best = { grams: g, bad, dist };
  }
  return best;
}

/** A candidate change: the fix, the day it leads to, and the kcal it moves (every copy counted). */
interface Candidate {
  fix: Fix;
  day: Day;
  moved: number;
}

/** What the builders need to know about the day. */
interface Context {
  day: Day;
  totals: Nutrients;
  table: IngredientTable;
  templates: readonly MealTemplate[];
  /** Foods the user eats: anything in their templates (no recipe parts like gluten flour). */
  eaten: ReadonlySet<string>;
}

function replaceRow(day: Day, slot: Slot, index: number, row: MealRow | null): Day {
  const items = mealIn(day, slot)?.items ?? [];
  return setItems(
    day,
    slot,
    row ? items.map((p, i) => (i === index ? row : p)) : items.filter((_, i) => i !== index),
  );
}

/** Rows a suggestion may change: within the fitter's limits, not fixed, not a seasoning. */
function changeableRows(meal: Meal, template: MealTemplate | undefined, table: IngredientTable) {
  return fitItems(meal, template, table)
    .map((item, index) => ({ item, index, row: meal.items[index]! }))
    .filter(
      ({ item, row }) =>
        item.min < item.max && macroGroup(lookup(table, row.ingredient)) !== "seasoning",
    );
}

/** A row's per-100 g values times the meal's copies: what 100 g more of it does to the day. */
const perDay = (ctx: Context, ingredient: string, count: number) =>
  scale(lookup(ctx.table, ingredient).per100g, count);

function adjustFix(
  ctx: Context,
  { slot, count, meal }: Planned,
  index: number,
  row: MealRow,
  item: FitItem,
): Candidate[] {
  const per = perDay(ctx, row.ingredient, count);
  const without = add(ctx.totals, scale(per, -row.grams / 100));
  // Within the row's bounds and, the other rows as they are, the meal's ratios (rice to beans).
  const band = ratioRange(meal.items, index, ctx.table);
  const min = Math.max(item.min, band.min);
  const max = Math.min(item.max, band.max);
  const { grams } = bestGrams(without, per, min, max, row.grams);
  if (grams === row.grams) return [];
  return [
    {
      fix: { kind: "adjust", slot, index, ingredient: row.ingredient, from: row.grams, to: grams },
      day: replaceRow(ctx.day, slot, index, { ...row, grams }),
      moved: Math.abs((per.kcal * (grams - row.grams)) / 100),
    },
  ];
}

function removeFix(
  ctx: Context,
  { slot, count }: Planned,
  index: number,
  row: MealRow,
): Candidate[] {
  const ing = lookup(ctx.table, row.ingredient);
  // Vegetables never go below their recipe amount.
  if (ing.group === "vegetable") return [];
  return [
    {
      fix: { kind: "remove", slot, index, ingredient: row.ingredient, from: row.grams },
      day: replaceRow(ctx.day, slot, index, null),
      moved: (ing.per100g.kcal * row.grams * count) / 100,
    },
  ];
}

function swapFixes(
  ctx: Context,
  { slot, meal, count }: Planned,
  index: number,
  row: MealRow,
): Candidate[] {
  if (lookup(ctx.table, row.ingredient).group === "vegetable") return [];
  return swapSuggestions(meal, index, ctx.templates, ctx.table)
    .filter((s) => ctx.eaten.has(s.ingredient.id))
    .map((s) => ({
      fix: {
        kind: "swap",
        slot,
        index,
        ingredient: row.ingredient,
        from: row.grams,
        replacement: s.ingredient.id,
        to: s.grams,
      },
      day: replaceRow(ctx.day, slot, index, {
        ...row,
        ingredient: s.ingredient.id,
        grams: s.grams,
      }),
      moved: Math.abs(s.kcalChange * count),
    }));
}

/**
 * Foods the user eats at this kind of meal (from their templates on the same
 * list) that would help, at the best amount within the bounds of their role.
 */
function addFixes(
  ctx: Context,
  { slot, meal, count }: Planned,
  template?: MealTemplate,
): Candidate[] {
  const here = new Set(meal.items.map((p) => p.ingredient));
  const list = template?.slot;
  const pool = new Set(
    ctx.templates.filter((t) => t.slot === list).flatMap((t) => t.items.map((i) => i.ingredient)),
  );
  const now = badness(ctx.totals);
  return [...pool].flatMap((id) => {
    const ing = lookup(ctx.table, id);
    const { bounds } = rowSpec({ ingredient: id, grams: 0 }, template, ctx.table);
    if (here.has(id) || !bounds || macroGroup(ing) === "seasoning") return [];
    const per = perDay(ctx, id, count);
    const { grams, bad } = bestGrams(ctx.totals, per, bounds.min, bounds.max, 0);
    if (bad >= now) return [];
    return [
      {
        fix: { kind: "add", slot, ingredient: id, to: grams },
        day: setItems(ctx.day, slot, [...meal.items, { ingredient: id, grams }]),
        moved: (per.kcal * grams) / 100,
      },
    ];
  });
}

function candidates(ctx: Context): Candidate[] {
  return owners(ctx.day).flatMap((owner) => {
    const { meal } = owner;
    if (meal.locked) return [];
    const template = ctx.templates.find((t) => t.id === meal.template);
    const rows = changeableRows(meal, template, ctx.table).flatMap(({ item, index, row }) => [
      ...adjustFix(ctx, owner, index, row, item),
      ...removeFix(ctx, owner, index, row),
      ...swapFixes(ctx, owner, index, row),
    ]);
    return [...rows, ...addFixes(ctx, owner, template)];
  });
}

/** On target first, smallest change first; the rest by how close they get, then size. */
function byBest(a: Suggestion, b: Suggestion): number {
  if (a.fixes !== b.fixes) return a.fixes ? -1 : 1;
  return a.fixes ? a.size - b.size : a.remaining - b.remaining || a.size - b.size;
}

/** The best suggestions in order, at most PER_KIND of each kind and LIMIT in all. */
function topPicks(sorted: readonly Suggestion[]): Suggestion[] {
  const perKind: Partial<Record<Fix["kind"], number>> = {};
  const picks: Suggestion[] = [];
  for (const s of sorted) {
    if (picks.length === LIMIT) break;
    const n = perKind[s.fix.kind] ?? 0;
    if (n === PER_KIND) continue;
    perKind[s.fix.kind] = n + 1;
    picks.push(s);
  }
  return picks;
}

export interface DayFixes {
  gap: DayGap;
  /** Best first; empty when no single change helps (e.g. every meal is locked). */
  suggestions: Suggestion[];
}

/**
 * When the day is fully planned but off its kcal range or macro split: the
 * gap, and single changes that bring it back, best first (see byBest). Kinds: adjust a row's grams, remove a row, add a
 * food the user eats at that meal, or swap a row for a suggested food at the
 * matched amount. A meal eaten twice changes for both copies, and counts
 * twice. Locked meals, eggs, walnuts, fixed amounts and seasonings
 * are left alone, vegetables never go below their recipe amount, rice and
 * beans move only within the meal's ratio band (an amount stops at its edge), and a change
 * may not break any other daily check that passes now. Null when the day is
 * on target or not fully planned.
 */
export function fixDay(
  day: Day,
  templates: readonly MealTemplate[],
  table: IngredientTable,
): DayFixes | null {
  const report = evaluateDay(day, templates, table);
  const gap = dayGap(report.totals);
  if (MAIN_SLOTS.some((s) => !mealIn(day, s)) || !gap.off) return null;
  const passing = report.checks.filter((c) => c.pass && c.id !== "kcal" && c.id !== "macros");
  const keepsPassing = (checks: Check[]) =>
    passing.every((p) => checks.find((c) => c.id === p.id)?.pass);
  const known = templatesOf(day, templates);
  const ctx: Context = {
    day,
    totals: report.totals,
    table,
    templates: known,
    eaten: new Set(known.flatMap((t) => t.items.map((i) => i.ingredient))),
  };
  const now = badness(report.totals);

  const suggestions = candidates(ctx).flatMap((c): Suggestion[] => {
    const after = evaluateDay(c.day, templates, table);
    const remaining = badness(after.totals);
    const realistic = after.meals[c.fix.slot]?.realism.pass ?? false;
    if (remaining >= now || !keepsPassing(after.checks) || !realistic) return [];
    const { totals, split } = after;
    const size = c.moved + KIND_COST[c.fix.kind];
    return [{ fix: c.fix, day: c.day, totals, split, fixes: remaining === 0, remaining, size }];
  });

  return { gap, suggestions: topPicks(suggestions.sort(byBest)) };
}
