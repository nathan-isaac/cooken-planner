import {
  lookup,
  scale,
  type IngredientTable,
  type MacroSplit,
  type Nutrients,
  type Portion,
} from "./nutrition.ts";
import {
  bandOf,
  limitHolds,
  limitRange,
  limitRows,
  mealLimits,
  roleOf,
  rowSpec,
  stiffnessOf,
  type MealCaps,
  type MealKind,
  type MealLimit,
  type RatioLimit,
  type Role,
} from "./realism.ts";

/** A day's meals in order: breakfast and lunch, and an optional third meal. */
export const SLOTS = ["breakfast", "lunch", "extra"] as const;
export type Slot = (typeof SLOTS)[number];
/** The meals every day has; the meal list has a list for each. */
export const MAIN_SLOTS = ["breakfast", "lunch"] as const;
export type MainSlot = (typeof MAIN_SLOTS)[number];
/** Each slot in words, as the planner and its prompts say it. */
export const SLOT_NAME: Record<Slot, string> = {
  breakfast: "breakfast",
  lunch: "lunch",
  extra: "third meal",
};
/** The lists a slot's meal may come from: its own, or every list for the third meal. */
export const listsFor = (slot: Slot): readonly MainSlot[] =>
  slot === "extra" ? MAIN_SLOTS : [slot];

/** One ingredient of a meal from the user's list, with recipe grams, its job and how far it may move. */
export interface TemplateItem {
  ingredient: string;
  grams: number;
  role: Role;
  /** Absolute bounds in grams for fitting, swaps and the realism gate (every row but fixed ones). */
  min?: number;
  max?: number;
  /** Never scaled (e.g. a whole number of eggs, the daily walnuts). */
  fixed?: boolean;
}

export interface MealTemplate {
  id: string;
  name: string;
  /** The list it is on; any meal may also be the third meal. */
  slot: MainSlot;
  /** Caps by kind (data/realism.json); a plate when absent. */
  kind?: MealKind;
  /** The user's own wording from the raw meal list. */
  note?: string;
  items: TemplateItem[];
}

/** A row of a planned meal. */
export interface MealRow extends Portion {
  /**
   * The template row this one fills, by position: a swapped-in ingredient keeps
   * the row's bounds. None for a row the user added.
   */
  templateRow?: number;
  /** Locked by the user (2026-12-06): the planner never changes its grams; the user still may. */
  locked?: boolean;
}

/** A planned meal: a template from the user's meal list, with its own grams. */
export interface Meal {
  template: string;
  name: string;
  items: MealRow[];
}

export interface FitTarget {
  kcal: number;
  split: MacroSplit;
  /** Soft floor on fiber grams. */
  fiber?: number;
  /** Soft floor on grams of vegetables. */
  vegetables?: number;
  /** How hard the meals' caps pull, as a share of their usual weight (default 1). */
  caps?: number;
}

/** A gram amount to solve for: its recipe shape, its bounds, and how hard it holds to its dish. */
export interface FitItem {
  ingredient: string;
  /** Recipe grams the fit stays close to, scaled with the whole dish. */
  shape: number;
  min: number;
  max: number;
  /** Weight of staying at the dish's scale times the shape (see stiffnessOf); 0 when fixed. */
  stiffness: number;
}

/** One meal's items for a fit, with its caps when its grams can move. */
export interface FitMeal {
  items: FitItem[];
  caps?: MealCaps;
  /** How many times the day eats it (the same meal twice: one set of grams, counted twice). */
  count: number;
}

/** Pull toward the recipe's grams, so fitting keeps the dish recognisable; times each row's stiffness. */
const SHAPE = 0.02;
/** Pull of each meal's scale toward 1: weak, so a dish scales as a whole before any row distorts. */
const SCALE = 0.005;
/** How far one meal's scale may go. */
const SCALES = { min: 0.4, max: 3 };
/** Day targets win; a meal's caps (kcal band, protein floor, size, liquid) bend first. */
const WEIGHT = { day: 3000, fiber: 150, band: 150, protein: 150, size: 400, liquid: 150 };
/** Soft caps aim this far inside (a share of the day, or of the cap), so their small give lands inside. */
const MARGIN = 0.02;
const SWEEPS = 300;

export function mealFromTemplate(template: MealTemplate): Meal {
  return {
    template: template.id,
    name: template.name,
    items: template.items.map((item, i) => ({
      ingredient: item.ingredient,
      grams: item.grams,
      templateRow: i,
    })),
  };
}

/**
 * Bounds for a meal's items, from each row's spec (see rowSpec), and how hard
 * each holds to the dish (by role and the meal's kind); a row without bounds
 * keeps its grams.
 */
export function fitItems(
  meal: Meal,
  template: MealTemplate | undefined,
  table: IngredientTable,
): FitItem[] {
  return meal.items.map((p) => {
    const { role, bounds } = rowSpec(p, template, table);
    if (!bounds || p.locked) return kept(p);
    const { grams: shape, min, max } = bounds;
    return { ingredient: p.ingredient, shape, min, max, stiffness: stiffnessOf(role, template) };
  });
}

const kept = (p: Portion): FitItem => ({
  ingredient: p.ingredient,
  shape: p.grams,
  min: p.grams,
  max: p.grams,
  stiffness: 0,
});

export function fixedItems(meal: Meal): FitItem[] {
  return meal.items.map(kept);
}

interface Row {
  /** Per gram of each item, already divided by the row's scale. */
  a: number[];
  target: number;
  weight: number;
  /** Only penalise being below (floor) or above (ceiling) the target. */
  side?: "floor" | "ceiling";
}

/**
 * The day's kcal and macro shares, and the fiber or vegetable floor when one
 * is aimed for; `per` and `veg` (grams of vegetables per gram) count each copy.
 */
function dayRows(per: Nutrients[], veg: number[], target: FitTarget): Row[] {
  const k = target.kcal;
  // Macro shares are linear once written as 4P - share * (4P + 4C + 9F) = 0.
  const energy = (p: Nutrients) => 4 * p.protein + 4 * p.carbs + 9 * p.fat;
  const share = (m: "protein" | "carbs", p: Nutrients) =>
    (4 * p[m] - target.split[m] * energy(p)) / 100 / k;
  const out: Row[] = [
    { a: per.map((p) => p.kcal / 100 / k), target: 1, weight: WEIGHT.day },
    { a: per.map((p) => share("protein", p)), target: 0, weight: WEIGHT.day },
    { a: per.map((p) => share("carbs", p)), target: 0, weight: WEIGHT.day },
  ];
  if (target.fiber) {
    const f = target.fiber;
    const a = per.map((p) => p.fiber / 100 / f);
    out.push({ a, target: 1, weight: WEIGHT.fiber, side: "floor" });
  }
  if (target.vegetables) {
    const v = target.vegetables;
    out.push({
      a: veg.map((y) => y / v),
      target: 1,
      weight: WEIGHT.fiber,
      side: "floor",
    });
  }
  return out;
}

/**
 * One meal's caps as soft rows: its share of the day's kcal within the band,
 * its protein floor, its size cap and a shake's liquid share. `mine` keeps a
 * coefficient for the meal's own items and zeroes the rest.
 */
function capRows(
  caps: MealCaps,
  mine: (f: (p: Nutrients, i: number) => number) => number[],
  liquid: boolean[],
  target: FitTarget,
): Row[] {
  const k = target.kcal;
  const weight = target.caps ?? 1;
  const kcal = mine((p) => p.kcal / 100 / k);
  const out: Row[] = [
    { a: kcal, target: caps.kcalShare.min + MARGIN, weight: weight * WEIGHT.band, side: "floor" },
    { a: kcal, target: caps.kcalShare.max - MARGIN, weight: weight * WEIGHT.band, side: "ceiling" },
    {
      a: mine((p) => p.protein / 100 / caps.proteinMin),
      target: 1,
      weight: weight * WEIGHT.protein,
      side: "floor",
    },
    {
      a: mine(() => 1 / caps.maxGrams),
      target: 1 - MARGIN,
      weight: weight * WEIGHT.size,
      side: "ceiling",
    },
  ];
  const wet = caps.liquid;
  if (wet) {
    const a = mine((_, i) => ((liquid[i] ? 1 : 0) - wet.share) / caps.maxGrams);
    out.push({ a, target: MARGIN, weight: weight * WEIGHT.liquid, side: "floor" });
  }
  return out;
}

/** Whether a row's residual counts: always, or only on its side of the target. */
const active = (row: Row, r: number) =>
  row.side === "floor" ? r < 0 : row.side === "ceiling" ? r > 0 : true;

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));

/** A coordinate descent in progress: the grams, each row's residual and each meal's scale. */
interface Descent {
  items: readonly FitItem[];
  owner: readonly number[];
  rows: readonly Row[];
  /** Each item's rows with a non-zero coefficient, so a step only touches those. */
  touches: readonly number[][];
  x: number[];
  r: number[];
  s: number[];
}

/** A hard limit, with the rows that move it and every row they touch. */
interface Hard {
  limit: RatioLimit;
  moving: number[];
  touched: number[];
}

/** How hard an item is pulled toward its recipe grams times its meal's scale (pulledTo). */
function pullWeight(d: Descent, i: number) {
  const g = d.items[i]!.shape || 1;
  return (SHAPE * d.items[i]!.stiffness) / (g * g);
}
const pulledTo = (d: Descent, i: number) => (d.items[i]!.shape || 1) * (d.s[d.owner[i]!] ?? 1);

/** Move an item by some grams, keeping the residuals in step. */
function move(d: Descent, i: number, by: number) {
  d.x[i] = d.x[i]! + by;
  for (const k of d.touches[i]!) d.r[k] = d.r[k]! + d.rows[k]!.a[i]! * by;
}

/** A limit with each row index moved by `f` (a meal's rows into the day's, or back). */
function shifted(limit: MealLimit, f: (i: number) => number): MealLimit {
  return limit.kind === "ratio"
    ? { ...limit, part: limit.part.map(f), of: limit.of.map(f) }
    : { ...limit, rows: limit.rows.map(f) };
}

/**
 * The limits of every meal (the ratios, rice to beans, and protein powder's 2
 * scoops) as hard constraints on the day's items, the rows brought into each
 * first: a ratio's part side (rice) within its bounds, then the other (beans);
 * a most in grams by taking from its rows. A limit no row can bring into its
 * band (a locked meal) is left out.
 */
function hardLimits(
  meals: readonly FitMeal[],
  starts: readonly number[],
  x: number[],
  table: IngredientTable,
): MealLimit[] {
  const items = meals.flatMap((m) => m.items);
  const limits = meals.flatMap((m, j) =>
    mealLimits(m.items, table).map((l) => shifted(l, (i) => i + starts[j]!)),
  );
  const total = (rows: number[]) => rows.reduce((g, i) => g + x[i]!, 0);
  /** Rows moved, each within its bounds, until their total is within lo-hi. */
  const into = (rows: number[], lo: number, hi: number) => {
    let left = clamp(total(rows), lo, hi) - total(rows);
    for (const i of rows) {
      const next = clamp(x[i]! + left, items[i]!.min, items[i]!.max);
      left -= next - x[i]!;
      x[i] = next;
    }
  };
  for (const l of limits) {
    if (l.kind === "grams") {
      into(l.rows, -Infinity, l.max);
      continue;
    }
    const band = bandOf(l.rule);
    into(l.part, band.lo * total(l.of), band.hi * total(l.of));
    const p = total(l.part);
    into(l.of, band.ofLo * p, band.ofHi === Infinity ? Infinity : band.ofHi * p);
  }
  return limits.filter((l) => limitHolds(l, x));
}

/** An item's bounds narrowed so every limit it is in still holds, never shutting out where it is. */
function bounded(d: Descent, i: number, limits: readonly MealLimit[]) {
  const item = d.items[i]!;
  const xi = d.x[i]!;
  let lo = item.min;
  let hi = item.max;
  for (const l of limits) {
    const range = limitRange(l, d.x, i);
    lo = Math.max(lo, Math.min(range.min, xi));
    hi = Math.min(hi, Math.max(range.max, xi));
  }
  return { lo, hi };
}

/** One coordinate step: the item to its best grams with the others held, within its bounds. */
function step(d: Descent, i: number, limits: readonly MealLimit[]) {
  const item = d.items[i]!;
  if (item.min === item.max) return;
  const xi = d.x[i]!;
  const w = pullWeight(d, i);
  let num = w * pulledTo(d, i);
  let den = w;
  for (const k of d.touches[i]!) {
    const row = d.rows[k]!;
    const rk = d.r[k]!;
    if (!active(row, rk)) continue;
    const ai = row.a[i]!;
    num -= row.weight * ai * (rk - ai * xi);
    den += row.weight * ai * ai;
  }
  const { lo, hi } = bounded(d, i, limits);
  move(d, i, clamp(den > 0 ? num / den : xi, lo, hi) - xi);
}

/** The steps t (times each moving item's grams) that keep it in bounds and every limit held. */
function stepRange(d: Descent, moving: readonly number[], limits: readonly MealLimit[]) {
  let lo = -Infinity;
  let hi = Infinity;
  // a * t >= b, as a bound on t.
  const atLeast = (a: number, b: number) => {
    if (a > 0) lo = Math.max(lo, b / a);
    else if (a < 0) hi = Math.min(hi, b / a);
  };
  for (const i of moving) {
    atLeast(d.x[i]!, d.items[i]!.min - d.x[i]!);
    atLeast(-d.x[i]!, d.x[i]! - d.items[i]!.max);
  }
  const sum = (rows: number[], only?: readonly number[]) =>
    rows.reduce((g, i) => (only && !only.includes(i) ? g : g + d.x[i]!), 0);
  for (const l of limits) {
    if (l.kind === "grams") {
      atLeast(-sum(l.rows, moving), sum(l.rows) - l.max);
      continue;
    }
    const { rule, part, of } = l;
    const dp = sum(part, moving);
    const dO = sum(of, moving);
    const { lo: min, hi: max } = bandOf(rule);
    atLeast(dp - min * dO, min * sum(of) - sum(part));
    atLeast(max * dO - dp, sum(part) - max * sum(of));
  }
  return { lo: Math.min(lo, 0), hi: Math.max(hi, 0) };
}

/**
 * A step that scales both sides of a limit together (rice and beans as one,
 * so their ratio stays), so the descent does not stall on the band's edge:
 * the best step along that line, within bounds and every limit.
 */
function together(d: Descent, { moving, touched }: Hard, limits: readonly MealLimit[]) {
  let slope = 0;
  let curve = 0;
  for (const i of moving) {
    const w = pullWeight(d, i);
    slope += w * (d.x[i]! - pulledTo(d, i)) * d.x[i]!;
    curve += w * d.x[i]! * d.x[i]!;
  }
  for (const k of touched) {
    const row = d.rows[k]!;
    if (!active(row, d.r[k]!)) continue;
    const ad = moving.reduce((g, i) => g + row.a[i]! * d.x[i]!, 0);
    slope += row.weight * d.r[k]! * ad;
    curve += row.weight * ad * ad;
  }
  if (curve <= 0) return;
  const { lo, hi } = stepRange(d, moving, limits);
  const t = clamp(-slope / curve, lo, hi);
  for (const i of moving) move(d, i, t * d.x[i]!);
}

/** The scale that best fits a meal's rows (items `from` to `to`), pulled weakly toward 1. */
function rescale(d: Descent, j: number, from: number, to: number) {
  let num = SCALE;
  let den = SCALE;
  for (let i = from; i < to; i++) {
    const item = d.items[i]!;
    if (item.min === item.max || !item.shape) continue;
    num += SHAPE * item.stiffness * (d.x[i]! / item.shape);
    den += SHAPE * item.stiffness;
  }
  d.s[j] = clamp(num / den, SCALES.min, SCALES.max);
}

/**
 * Whole grams for a meal's items that still keep its limits: each row rounded,
 * then a limit's largest moving part row (rice) set into the band its other
 * side (beans) allows, else its largest moving other row. Rows that cannot
 * move keep their grams as they are (the walnuts split over copies: 14.5 g).
 */
function roundedGrams(items: readonly FitItem[], x: readonly number[], limits: MealLimit[]) {
  const grams = items.map((item, i) => (item.min === item.max ? item.min : Math.round(x[i]!)));
  const largest = (rows: number[]) =>
    rows
      .filter((i) => items[i]!.min < items[i]!.max)
      .sort((a, b) => grams[b]! - grams[a]!)
      .at(0);
  for (const l of limits)
    for (const i of l.kind === "ratio" ? [largest(l.part), largest(l.of)] : [largest(l.rows)]) {
      if (i === undefined || limitHolds(l, grams)) continue;
      const { min, max } = limitRange(l, grams, i);
      const lo = Math.max(items[i]!.min, Math.ceil(min - 1e-9));
      const hi = Math.min(items[i]!.max, Math.floor(max + 1e-9));
      if (lo <= hi) grams[i] = clamp(grams[i]!, lo, hi);
    }
  return grams;
}

/**
 * Grams for each meal's items so the day hits the target kcal and macro split
 * (and the fiber floor where it can). Each meal with caps gets a free scale:
 * every row is pulled toward its recipe grams times that scale, stiff rows
 * (liquid, vegetables, flavour, every row of a set meal) harder than flex rows
 * (grain, legume, fat, protein of a flexible meal), so a dish scales as a
 * whole first and only then do its flex rows give. The caps are soft rows that
 * yield to the day's targets; a meal's ratios (rice to beans) are hard: every
 * step stays within them. A meal eaten twice has one set of grams that
 * counts twice toward the day; its caps hold per copy. Bounded least squares
 * by coordinate descent on a small convex problem; returns whole grams per meal
 * for the rows that move.
 */
export function solve(
  meals: readonly FitMeal[],
  target: FitTarget,
  table: IngredientTable,
): number[][] {
  const items = meals.flatMap((m) => m.items);
  const owner = meals.flatMap((m, j) => m.items.map(() => j));
  const per = items.map((i) => lookup(table, i.ingredient).per100g);
  const count = owner.map((j) => meals[j]!.count);
  const liquid = items.map((i) => roleOf(lookup(table, i.ingredient)) === "liquid");
  const veg = items.map((i, at) =>
    lookup(table, i.ingredient).group === "vegetable" ? count[at]! : 0,
  );
  const rows = [
    ...dayRows(
      per.map((p, at) => scale(p, count[at]!)),
      veg,
      target,
    ),
    ...meals.flatMap((m, j) =>
      m.caps
        ? capRows(m.caps, (f) => per.map((p, i) => (owner[i] === j ? f(p, i) : 0)), liquid, target)
        : [],
    ),
  ];
  const starts = meals.map((_, j) => meals.slice(0, j).reduce((n, m) => n + m.items.length, 0));
  const ends = meals.map((m, j) => starts[j]! + m.items.length);
  const x = items.map((i) => clamp(i.shape, i.min, i.max));
  const limits = hardLimits(meals, starts, x, table);
  const touches = items.map((_, i) => rows.flatMap((row, k) => (row.a[i] ? [k] : [])));
  const limitsOf = items.map((_, i) => limits.filter((l) => limitRows(l).includes(i)));
  // Ratios also move as a whole (together), so they do not stall on their band's edge; a most
  // in grams (2 scoops) has no other side to stall against.
  const hard = limits
    .filter((l): l is RatioLimit => l.kind === "ratio")
    .map((limit): Hard => {
      const moving = limitRows(limit).filter((i) => items[i]!.min < items[i]!.max);
      return { limit, moving, touched: [...new Set(moving.flatMap((i) => touches[i]!))] };
    });
  const d: Descent = {
    items,
    owner,
    rows,
    touches,
    x,
    r: rows.map((row) => row.a.reduce((sum, ai, i) => sum + ai * x[i]!, 0) - row.target),
    s: meals.map(() => 1),
  };

  for (let sweep = 0; sweep < SWEEPS; sweep++) {
    for (let i = 0; i < items.length; i++) step(d, i, limitsOf[i]!);
    for (const h of hard) together(d, h, limits);
    meals.forEach((_, j) => rescale(d, j, starts[j]!, ends[j]!));
  }
  return meals.map((m, j) => {
    const at = starts[j]!;
    const mine = limits
      .filter((l) => owner[limitRows(l)[0]!] === j)
      .map((l) => shifted(l, (i) => i - at));
    return roundedGrams(m.items, x.slice(at, ends[j]), mine);
  });
}
