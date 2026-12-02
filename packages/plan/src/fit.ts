import {
  lookup,
  scale,
  type IngredientTable,
  type MacroSplit,
  type Nutrients,
  type Portion,
} from "./nutrition.ts";
import {
  roleOf,
  rowSpec,
  stiffnessOf,
  type MealCaps,
  type MealKind,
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
    if (!bounds) return kept(p);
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

/**
 * Grams for each meal's items so the day hits the target kcal and macro split
 * (and the fiber floor where it can). Each meal with caps gets a free scale:
 * every row is pulled toward its recipe grams times that scale, stiff rows
 * (liquid, vegetables, flavour, every row of a set meal) harder than flex rows
 * (grain, legume, fat, protein of a flexible meal), so a dish scales as a
 * whole first and only then do its flex rows give. The caps are soft rows that
 * yield to the day's targets. A meal eaten twice has one set of grams that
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
  const starts = meals.map((_, j) => owner.indexOf(j));
  const per = items.map((i) => lookup(table, i.ingredient).per100g);
  const count = owner.map((j) => meals[j]!.count);
  const liquid = items.map((i) => roleOf(lookup(table, i.ingredient)) === "liquid");
  const veg = items.map((i, at) =>
    lookup(table, i.ingredient).group === "vegetable" ? count[at]! : 0,
  );
  const R = [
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
  const x = items.map((i) => Math.min(i.max, Math.max(i.min, i.shape)));
  const s = meals.map(() => 1);
  const r = R.map((row) => row.a.reduce((sum, ai, i) => sum + ai * (x[i] ?? 0), 0) - row.target);

  // Each item's rows with a non-zero coefficient, so a step only touches those.
  const touches = items.map((_, i) => R.flatMap((row, k) => (row.a[i] ? [k] : [])));

  const step = (item: FitItem, i: number) => {
    if (item.min === item.max) return;
    const xi = x[i] ?? 0;
    const g = item.shape || 1;
    const w = (SHAPE * item.stiffness) / (g * g);
    let num = w * g * (s[owner[i]!] ?? 1);
    let den = w;
    for (const k of touches[i]!) {
      const row = R[k]!;
      const rk = r[k]!;
      if (!active(row, rk)) continue;
      const ai = row.a[i]!;
      num -= row.weight * ai * (rk - ai * xi);
      den += row.weight * ai * ai;
    }
    const next = Math.min(item.max, Math.max(item.min, den > 0 ? num / den : xi));
    for (const k of touches[i]!) r[k] = r[k]! + R[k]!.a[i]! * (next - xi);
    x[i] = next;
  };
  /** The scale that best fits the meal's rows, pulled weakly toward 1. */
  const rescale = (m: FitMeal, j: number) => {
    let num = SCALE;
    let den = SCALE;
    m.items.forEach((item, at) => {
      if (item.min === item.max || !item.shape) return;
      num += SHAPE * item.stiffness * ((x[(starts[j] ?? 0) + at] ?? 0) / item.shape);
      den += SHAPE * item.stiffness;
    });
    s[j] = Math.min(SCALES.max, Math.max(SCALES.min, num / den));
  };

  for (let sweep = 0; sweep < SWEEPS; sweep++) {
    items.forEach(step);
    meals.forEach(rescale);
  }
  let at = 0;
  // Rows that cannot move keep their grams as they are (the walnuts split over copies: 14.5 g).
  return meals.map((m) =>
    m.items.map((item) => {
      const grams = x[at++] ?? 0;
      return item.min === item.max ? item.min : Math.round(grams);
    }),
  );
}
