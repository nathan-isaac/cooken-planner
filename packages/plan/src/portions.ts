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
import {
  capsOf,
  limitHolds,
  limitRange,
  ratioLimits,
  rowSpec,
  type RatioLimit,
  type Role,
} from "./realism.ts";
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

/** Grams within lo-hi, whole. */
interface Range {
  min: number;
  max: number;
}

const OPEN: Range = { min: -Infinity, max: Infinity };

/** The row's bounds narrowed to a ratio's band, whole grams; the bounds alone when the band misses them. */
function within(r: Movable, band: Range): Range {
  const min = Math.max(r.min, Math.ceil(band.min - 1e-9));
  const max = Math.min(r.max, Math.floor(band.max + 1e-9));
  return min <= max ? { min, max } : { min: r.min, max: r.max };
}

const clamp = ({ min, max }: Range, g: number) => Math.round(Math.min(max, Math.max(min, g)));

/**
 * The portions a row may take: the steps below and above its grams (only the
 * nearest past the first `snapRows` rows), those within its bounds and its
 * meal's ratio band; when no step fits, the nearest whole gram that does.
 */
function choices(r: Movable, both: boolean, band: Range): number[] {
  const range = within(r, band);
  const at = r.grams / r.step;
  const steps = both ? [Math.floor(at), Math.ceil(at)] : [Math.round(at)];
  const fit = steps
    .map((k) => Math.round(k * r.step))
    .filter((g) => g >= range.min - 1e-9 && g <= range.max + 1e-9);
  return fit.length ? [...new Set(fit)] : [clamp(range, Math.round(at) * r.step)];
}

/**
 * The closing row's grams that best put the day on its kcal and macro split
 * (least squares on the fit's day rows, in closed form), within its bounds
 * and its meal's ratio band.
 */
function closeGrams(totals: Nutrients, r: Movable, band: Range): number {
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
  return clamp(within(r, band), den > 0 ? num / den : r.grams);
}

/** A ratio (rice to beans, data/realism.json) of a meal whose rows snap, and the meal's fitted grams. */
interface Band {
  slot: Slot;
  limit: RatioLimit;
  fitted: number[];
}

function bandsOf(day: Day, rows: readonly Movable[], table: IngredientTable): Band[] {
  const slots = new Set(rows.map((r) => r.slot));
  return owners(day)
    .filter((p) => slots.has(p.slot))
    .flatMap(({ meal }) =>
      ratioLimits(meal.items, table).map((limit) => ({
        slot: meal.slot,
        limit,
        fitted: meal.items.map((p) => p.grams),
      })),
    );
}

/** The meal's grams with the rows picked so far (`order[k]` at `grams[k]`). */
function gramsIn(band: Band, order: readonly Movable[], grams: readonly number[]): number[] {
  const out = [...band.fitted];
  grams.forEach((g, k) => {
    const r = order[k]!;
    if (r.slot === band.slot) out[r.index] = g;
  });
  return out;
}

/** Whether a ratio's row is among those still to pick (after `k`). */
const later = (band: Band, order: readonly Movable[], k: number, index: number) =>
  order.some((o, at) => at > k && o.slot === band.slot && o.index === index);

/**
 * The grams `order[k]` may take so its meal's ratios hold with the rows
 * picked before it (`grams`); open for a ratio whose other side is still to pick.
 */
function bandRange(
  bands: readonly Band[],
  order: readonly Movable[],
  k: number,
  grams: readonly number[],
): Range {
  const r = order[k]!;
  let { min, max } = OPEN;
  for (const band of bands) {
    const { part, of, base } = band.limit;
    // A ratio's other side, or for a most in grams (2 scoops) the other rows it adds up.
    const mates = base ? part.filter((i) => i !== r.index) : of;
    const other = part.includes(r.index) ? mates : of.includes(r.index) ? part : undefined;
    if (band.slot !== r.slot || !other || (!base && !other.length)) continue;
    if (other.some((i) => later(band, order, k, i))) continue;
    const range = limitRange(band.limit, gramsIn(band, order, grams), r.index);
    min = Math.max(min, range.min);
    max = Math.min(max, range.max);
  }
  return { min, max };
}

interface Leaf {
  /** Grams of each row in order, the closing row last. */
  grams: number[];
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

/** What to combine: the rows in order (the closing row last), which try both steps, and the ratios to keep. */
interface Walk {
  order: readonly Movable[];
  both: readonly boolean[];
  bands: readonly Band[];
  base: Nutrients;
  close?: Movable;
}

/**
 * Every combination of the rows' portions, the closing row solved for each,
 * by distance to target; none that breaks a meal's ratio.
 */
function combinations({ order, both, bands, base, close }: Walk) {
  const free = close ? order.length - 1 : order.length;
  const leaves: Leaf[] = [];
  const pick: number[] = [];
  const leaf = (totals: Nutrients) => {
    const grams = pick.slice(0, free);
    let all = totals;
    if (close) {
      const g = closeGrams(totals, close, bandRange(bands, order, free, grams));
      grams.push(g);
      all = add(totals, scale(close.per, g));
    }
    if (bands.every((b) => limitHolds(b.limit, gramsIn(b, order, grams))))
      leaves.push({ grams, off: distance(all), onTarget: onTarget(all) });
  };
  const walk = (i: number, totals: Nutrients) => {
    if (i === free) return leaf(totals);
    for (const g of choices(order[i]!, both[i]!, bandRange(bands, order, i, pick.slice(0, i)))) {
      pick[i] = g;
      walk(i + 1, add(totals, scale(order[i]!.per, g)));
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
 * combination works). No combination breaks a meal's ratio (rice to beans):
 * rice takes a portion within the band its beans leave, or the nearest whole
 * gram that does. The combination closest to the targets that keeps every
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
  const bands = bandsOf(day, rows, table);
  for (const close of closingRows(rows)) {
    const next = snapAround(day, rows, close, base, keep, bands);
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

/**
 * The closest combination of portions around one closing row that keeps every
 * check, if any. A ratio's part side (rice) is picked after its other side
 * (beans), so it can take a portion within the band they leave.
 */
function snapAround(
  day: Day,
  rows: readonly Movable[],
  close: Movable | undefined,
  base: Nutrients,
  keep: Keep,
  bands: readonly Band[],
): Day | undefined {
  const isPart = (r: Movable) =>
    bands.some((b) => b.slot === r.slot && b.limit.part.includes(r.index));
  const free = rows.filter((r) => r !== close).sort((a, b) => kcalOf(b) - kcalOf(a));
  const both = new Map(free.map((r, i) => [r, i < DATA.snapRows]));
  const ordered = [...free.filter((r) => !isPart(r)), ...free.filter(isPart)];
  const order = close ? [...ordered, close] : ordered;
  const walk = { order, both: order.map((r) => both.get(r) ?? false), bands, base, close };
  const leaves = combinations(walk).filter((l) => !keep.hits || l.onTarget);
  for (const leaf of leaves.slice(0, TRIES)) {
    const next = withGrams(day, order, leaf.grams);
    if (keep.keeps(next)) return next;
  }
  return undefined;
}
