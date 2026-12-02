import portionsJson from "../data/portions.json";
import {
  DAY_TARGET,
  dayTotals,
  distance,
  evaluateDay,
  mealCount,
  owners,
  planned,
  setItems,
  templatesOf,
  type Day,
  type Planned,
} from "./day.ts";
import { fitItems, type MainSlot, type MealTemplate, type Slot } from "./fit.ts";
import {
  add,
  ATWATER,
  lookup,
  MACROS,
  macroSplit,
  scale,
  type Ingredient,
  type IngredientTable,
  type Nutrients,
  type Portion,
} from "./nutrition.ts";
import { capsOf, rowSpec, type Role } from "./realism.ts";
import { TARGETS } from "./targets.ts";

const DATA = portionsJson as {
  /** Household units in order of preference, each with the step it is used in (1/8 cup). */
  steps: [string, number][];
  /** The step for a food with none of those units. */
  gramsStep: number;
  /** At most this many rows try both their floor and ceiling portion (2^n combinations). */
  snapRows: number;
  /** Roles a closing row may have: what a plate bends first. */
  flexRoles: Role[];
  /** Roles that keep their fitted grams (a pinch of seasoning). */
  unsnapped: Role[];
  /** Meals from these lists eaten more than once a day are cooked as one batch: exact grams. */
  batched: MainSlot[];
};

interface Step {
  unit: string;
  /** Grams of one unit, and the share of it one step is. */
  per: number;
  share: number;
  grams: number;
}

function stepOf(ing: Ingredient): Step | undefined {
  for (const [unit, share] of DATA.steps) {
    const per = ing.units?.[unit];
    if (per) return { unit, per, share, grams: per * share };
  }
  return undefined;
}

/** An amount in a household unit, e.g. 1.25 cup or 3 egg. */
export interface Household {
  amount: number;
  unit: string;
}

/** A row's grams as a household amount when they sit on one of its unit's steps (to the gram). */
export function household(row: Portion, table: IngredientTable): Household | null {
  const step = stepOf(lookup(table, row.ingredient));
  if (!step) return null;
  const k = Math.round(row.grams / step.grams);
  if (k < 1 || Math.abs(row.grams - k * step.grams) > 0.5 + 1e-9) return null;
  return { amount: k * step.share, unit: step.unit };
}

/** A row of an unlocked meal whose grams may move: where it is and what a gram of it adds to the day. */
interface Movable {
  slot: Slot;
  index: number;
  grams: number;
  min: number;
  max: number;
  step: number;
  role: Role;
  flexible: boolean;
  /** Per gram, every copy of the meal counted. */
  per: Nutrients;
}

function movable(
  { meal, count }: Planned,
  templates: readonly MealTemplate[],
  table: IngredientTable,
  meals: number,
): Movable[] {
  const template = templates.find((t) => t.id === meal.template);
  const { flexible } = capsOf(template, meals);
  return fitItems(meal, template, table).flatMap((item, index) => {
    const row = meal.items[index]!;
    const { role } = rowSpec(row, template, table);
    if (item.min >= item.max || DATA.unsnapped.includes(role)) return [];
    const ing = lookup(table, row.ingredient);
    const step = stepOf(ing)?.grams ?? DATA.gramsStep;
    const per = scale(ing.per100g, count / 100);
    return [{ slot: meal.slot, index, grams: row.grams, ...item, step, role, flexible, per }];
  });
}

/** A meal the day eats more than once (linked or as free copies) from a list cooked in batches. */
function batched(p: Planned, day: Day, templates: readonly MealTemplate[]): boolean {
  const list = templates.find((t) => t.id === p.meal.template)?.slot;
  if (!list || !DATA.batched.includes(list)) return false;
  return (
    p.count > 1 || owners(day).some((o) => o.slot !== p.slot && o.meal.template === p.meal.template)
  );
}

/** The slots eating a meal cooked as one batch (a lunch eaten twice): it keeps exact grams. */
export function batchedSlots(day: Day, templates: readonly MealTemplate[]): Slot[] {
  const known = templatesOf(day, templates);
  return planned(day)
    .filter((p) => batched(p, day, known))
    .map((p) => p.slot);
}

const kcalOf = (r: Movable) => r.per.kcal * r.grams;

/**
 * Rows that may stay continuous to close the gap, in the order they are
 * tried: flex rows, those of the flexible meal first, biggest first. With
 * none, every row snaps (`undefined`).
 */
function closingRows(rows: readonly Movable[]): (Movable | undefined)[] {
  const rank = (r: Movable) => (r.flexible ? 1e6 : 0) + kcalOf(r);
  const flex = rows.filter((r) => DATA.flexRoles.includes(r.role));
  return flex.length ? flex.sort((a, b) => rank(b) - rank(a)) : [undefined];
}

const clamp = (r: Movable, g: number) => Math.round(Math.min(r.max, Math.max(r.min, g)));

/**
 * The portions a row may take: the steps below and above its grams (only the
 * nearest past the first `snapRows` rows), those within its bounds; when no
 * step fits its bounds, the nearest bound.
 */
function choices(r: Movable, both: boolean): number[] {
  const at = r.grams / r.step;
  const steps = both ? [Math.floor(at), Math.ceil(at)] : [Math.round(at)];
  const fit = steps
    .map((k) => Math.round(k * r.step))
    .filter((g) => g >= r.min - 1e-9 && g <= r.max + 1e-9);
  return fit.length ? [...new Set(fit)] : [clamp(r, Math.round(at) * r.step)];
}

/**
 * The closing row's grams that best put the day on its kcal and macro split
 * (least squares on the fit's day rows, in closed form), within its bounds.
 */
function closeGrams(totals: Nutrients, r: Movable): number {
  const k = DAY_TARGET.kcal;
  const { split } = DAY_TARGET;
  const energy = (n: Nutrients) => MACROS.reduce((e, m) => e + ATWATER[m] * n[m], 0);
  const share = (m: "protein" | "carbs", n: Nutrients) =>
    (ATWATER[m] * n[m] - split[m] * energy(n)) / k;
  const rows = [
    [r.per.kcal / k, totals.kcal / k - 1],
    [share("protein", r.per), share("protein", totals)],
    [share("carbs", r.per), share("carbs", totals)],
  ] as const;
  const den = rows.reduce((s, [a]) => s + a * a, 0);
  const num = rows.reduce((s, [a, rest]) => s - a * rest, 0);
  return clamp(r, den > 0 ? num / den : r.grams);
}

interface Leaf {
  grams: number[];
  close: number;
  off: number;
  /** Within the kcal range and every macro share's tolerance. */
  onTarget: boolean;
}

function onTarget(totals: Nutrients): boolean {
  const split = macroSplit(totals);
  const { kcal, macros, macroTolerance } = TARGETS;
  if (totals.kcal < kcal.min || totals.kcal > kcal.max) return false;
  return MACROS.every((m) => Math.abs(split[m] - macros[m]) <= macroTolerance);
}

/** Every combination of the rows' portions, the closing row solved for each, by distance to target. */
function combinations(
  rows: readonly Movable[],
  options: number[][],
  base: Nutrients,
  close?: Movable,
) {
  const leaves: Leaf[] = [];
  const pick: number[] = [];
  const walk = (i: number, totals: Nutrients) => {
    if (i === rows.length) {
      const grams = close ? closeGrams(totals, close) : 0;
      const all = close ? add(totals, scale(close.per, grams)) : totals;
      leaves.push({ grams: [...pick], close: grams, off: distance(all), onTarget: onTarget(all) });
      return;
    }
    for (const g of options[i]!) {
      pick[i] = g;
      walk(i + 1, add(totals, scale(rows[i]!.per, g)));
    }
  };
  walk(0, base);
  return leaves.sort((a, b) => a.off - b.off);
}

/** The day with the rows at the given grams. */
function withGrams(day: Day, rows: readonly Movable[], grams: readonly number[]): Day {
  let next = day;
  for (const slot of new Set(rows.map((r) => r.slot))) {
    const items = owners(next)
      .find((p) => p.slot === slot)!
      .meal.items.map((p, i) => {
        const at = rows.findIndex((r) => r.slot === slot && r.index === i);
        return at < 0 ? p : { ...p, grams: grams[at]! };
      });
    next = setItems(next, slot, items);
  }
  return next;
}

/** How many of the closest combinations are checked in full before giving up. */
const TRIES = 100;

export interface Snapped {
  day: Day;
  /** False when no combination of portions kept every check the day passes: the day as it was. */
  snapped: boolean;
}

/**
 * Household portions for a fitted day: each movable row of an unlocked meal
 * goes to its step below or above (1/8 cup, 1/2 serving, 1/2 tbsp, a whole
 * egg, else 10 g; data/portions.json), and one flex row stays continuous to
 * close the gap (the biggest of the flexible meal first, then the next if no
 * combination works). The combination closest to the targets that keeps every
 * daily check the day passes wins; when none does, the day stays as it is
 * (snapped: false). Locked meals, a lunch eaten twice (one batch), eggs,
 * walnuts and seasonings keep their grams.
 */
export function snapDay(
  day: Day,
  templates: readonly MealTemplate[],
  table: IngredientTable,
): Snapped {
  const known = templatesOf(day, templates);
  const batch = batchedSlots(day, templates);
  const rows = owners(day)
    .filter((p) => !p.meal.locked && !batch.includes(p.slot))
    .flatMap((p) => movable(p, known, table, mealCount(day)));
  if (rows.length === 0) return { day, snapped: true };
  const base = rows.reduce((t, r) => add(t, scale(r.per, -r.grams)), dayTotals(day, table));
  const keep = keeping(day, templates, table);
  for (const close of closingRows(rows)) {
    const next = snapAround(day, rows, close, base, keep);
    if (next) return { day: next, snapped: true };
  }
  return { day, snapped: false };
}

/** What a snapped day must keep: every daily check the fitted day passes. */
interface Keep {
  /** The fitted day hits the kcal range and the split: combinations that miss either are skipped. */
  hits: boolean;
  keeps: (next: Day) => boolean;
}

function keeping(day: Day, templates: readonly MealTemplate[], table: IngredientTable): Keep {
  const passing = evaluateDay(day, templates, table).checks.filter((c) => c.pass);
  const hits = ["kcal", "macros"].every((id) => passing.some((c) => c.id === id));
  const keeps = (next: Day) => {
    const checks = evaluateDay(next, templates, table).checks;
    return passing.every((p) => checks.find((c) => c.id === p.id)?.pass);
  };
  return { hits, keeps };
}

/** The closest combination of portions around one closing row that keeps every check, if any. */
function snapAround(
  day: Day,
  rows: readonly Movable[],
  close: Movable | undefined,
  base: Nutrients,
  keep: Keep,
): Day | undefined {
  const free = rows.filter((r) => r !== close).sort((a, b) => kcalOf(b) - kcalOf(a));
  const options = free.map((r, i) => choices(r, i < DATA.snapRows));
  const order = close ? [...free, close] : free;
  const leaves = combinations(free, options, base, close).filter((l) => !keep.hits || l.onTarget);
  for (const leaf of leaves.slice(0, TRIES)) {
    const next = withGrams(day, order, close ? [...leaf.grams, leaf.close] : leaf.grams);
    if (keep.keeps(next)) return next;
  }
  return undefined;
}
