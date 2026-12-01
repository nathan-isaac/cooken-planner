import {
  lookup,
  type IngredientTable,
  type MacroSplit,
  type Nutrients,
  type Portion,
} from "./nutrition.ts";
import { addedBounds, neverScaled } from "./realism.ts";

export const SLOTS = ["breakfast", "lunch"] as const;
export type Slot = (typeof SLOTS)[number];

/** One ingredient of a meal from the user's list, with recipe grams and how far it may move. */
export interface TemplateItem {
  ingredient: string;
  grams: number;
  /** Bounds for fitting; default MIN_SHARE .. 3x grams (vegetables: grams .. 3x). */
  min?: number;
  max?: number;
  /** Never scaled (e.g. a whole number of eggs, the daily walnuts). */
  fixed?: boolean;
}

export interface MealTemplate {
  id: string;
  name: string;
  slot: Slot;
  tags?: string[];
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
}

/** A gram amount to solve for: where it starts, its recipe shape, and its bounds. */
export interface FitItem {
  ingredient: string;
  /** Recipe grams the fit stays close to. */
  shape: number;
  min: number;
  max: number;
}

/** Pull toward the recipe's grams, so fitting keeps the dish recognisable. */
const SHAPE = 0.02;
const SWEEPS = 600;
/** No ingredient drops below this share of its recipe grams, so a dish keeps its parts. */
const MIN_SHARE = 0.4;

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
 * Bounds for a meal's items. A row takes them from the template row it fills
 * (by position, whatever ingredient is there now); a row the user added takes
 * them from its role. Never from a row's current grams, so re-fitting cannot
 * drift: only fixed rows keep the grams they have.
 */
export function fitItems(
  meal: Meal,
  template: MealTemplate | undefined,
  table: IngredientTable,
): FitItem[] {
  return meal.items.map((p) => {
    const ing = lookup(table, p.ingredient);
    const t = p.templateRow === undefined ? undefined : template?.items[p.templateRow];
    const kept = { ingredient: p.ingredient, shape: p.grams, min: p.grams, max: p.grams };
    if (neverScaled(ing) || t?.fixed) return kept;
    if (!t) {
      const added = addedBounds(ing);
      return added
        ? { ingredient: p.ingredient, shape: added.grams, min: added.min, max: added.max }
        : kept;
    }
    const veg = lookup(table, t.ingredient).group === "vegetable";
    const min = t.min ?? (veg ? t.grams : t.grams * MIN_SHARE);
    return {
      ingredient: p.ingredient,
      shape: t.grams,
      min,
      max: Math.max(min, t.max ?? t.grams * 3),
    };
  });
}

export function fixedItems(meal: Meal): FitItem[] {
  return meal.items.map((p) => ({
    ingredient: p.ingredient,
    shape: p.grams,
    min: p.grams,
    max: p.grams,
  }));
}

interface Row {
  /** Per gram of each item, already divided by the row's scale. */
  a: number[];
  target: number;
  weight: number;
  /** Only penalise being below target. */
  floor?: boolean;
}

function rows(per: Nutrients[], target: FitTarget): Row[] {
  const k = target.kcal;
  // Macro shares are linear once written as 4P - share * (4P + 4C + 9F) = 0.
  const energy = (p: Nutrients) => 4 * p.protein + 4 * p.carbs + 9 * p.fat;
  const share = (m: "protein" | "carbs", p: Nutrients) =>
    (4 * p[m] - target.split[m] * energy(p)) / 100 / k;
  const out: Row[] = [
    { a: per.map((p) => p.kcal / 100 / k), target: 1, weight: 400 },
    { a: per.map((p) => share("protein", p)), target: 0, weight: 400 },
    { a: per.map((p) => share("carbs", p)), target: 0, weight: 400 },
  ];
  if (target.fiber) {
    const f = target.fiber;
    out.push({ a: per.map((p) => p.fiber / 100 / f), target: 1, weight: 20, floor: true });
  }
  return out;
}

/**
 * Grams for each item so their sum hits the target kcal and macro split (and the
 * fiber floor where it can), staying near each item's recipe shape within its
 * bounds. Bounded least squares by coordinate descent on a small convex problem;
 * returns whole grams.
 */
export function solve(
  items: readonly FitItem[],
  target: FitTarget,
  table: IngredientTable,
): number[] {
  const R = rows(
    items.map((i) => lookup(table, i.ingredient).per100g),
    target,
  );
  const x = items.map((i) => Math.min(i.max, Math.max(i.min, i.shape)));
  const r = R.map((row) => row.a.reduce((s, ai, i) => s + ai * (x[i] ?? 0), 0) - row.target);

  for (let sweep = 0; sweep < SWEEPS; sweep++) {
    items.forEach((item, i) => {
      if (item.min === item.max) return;
      const xi = x[i] ?? 0;
      const g = item.shape || 1;
      const lambda = SHAPE / (g * g);
      let num = lambda * g;
      let den = lambda;
      R.forEach((row, k) => {
        const rk = r[k] ?? 0;
        if (row.floor && rk >= 0) return;
        const ai = row.a[i] ?? 0;
        num -= row.weight * ai * (rk - ai * xi);
        den += row.weight * ai * ai;
      });
      const next = Math.min(item.max, Math.max(item.min, num / den));
      R.forEach((row, k) => (r[k] = (r[k] ?? 0) + (row.a[i] ?? 0) * (next - xi)));
      x[i] = next;
    });
  }
  return x.map((g) => Math.round(g));
}
