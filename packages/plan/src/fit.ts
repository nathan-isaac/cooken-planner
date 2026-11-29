import { lookup, type IngredientTable, type MacroSplit, type Nutrients } from "./nutrition.ts";
import type { Meal, MealTag, Slot } from "./week.ts";

/** One ingredient of a meal from the user's list, with default grams and how far it may move. */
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
  tags?: MealTag[];
  /** The user's own wording from the raw meal list. */
  note?: string;
  items: TemplateItem[];
}

export interface MealTarget {
  kcal: number;
  split: MacroSplit;
  /** Soft floor on fiber grams for this meal. */
  fiber?: number;
}

/** Pull toward the recipe's default grams, so fitting keeps the dish recognisable. */
const SHAPE = 0.02;
const SWEEPS = 600;
/** No ingredient drops below this share of its recipe grams, so a dish keeps its parts. */
const MIN_SHARE = 0.4;

interface Row {
  /** Per gram of each item, already divided by the row's scale. */
  a: number[];
  target: number;
  weight: number;
  /** Only penalise being below target. */
  floor?: boolean;
}

function rows(per: Nutrients[], target: MealTarget): Row[] {
  const k = target.kcal;
  // Macro shares are linear once written as 4P - share * (4P + 4C + 9F) = 0.
  const energy = (p: Nutrients) => 4 * p.protein + 4 * p.carbs + 9 * p.fat;
  const share = (m: "protein" | "carbs", p: Nutrients) =>
    (4 * p[m] - target.split[m] * energy(p)) / 100 / k;
  const out: Row[] = [
    { a: per.map((p) => p.kcal / 100 / k), target: 1, weight: 100 },
    { a: per.map((p) => share("protein", p)), target: 0, weight: 400 },
    { a: per.map((p) => share("carbs", p)), target: 0, weight: 400 },
  ];
  if (target.fiber) {
    const f = target.fiber;
    out.push({ a: per.map((p) => p.fiber / 100 / f), target: 1, weight: 2, floor: true });
  }
  return out;
}

/**
 * Scale a template's ingredients so the meal hits the target kcal and macro split
 * (and its fiber floor where it can). Bounded least squares by coordinate descent
 * on a small convex problem, then rounded to whole grams. Bounds default to
 * MIN_SHARE..3x the recipe grams; vegetables never shrink below the recipe's grams,
 * so the daily vegetable goal is not traded away.
 */
export function fitMeal(template: MealTemplate, target: MealTarget, table: IngredientTable): Meal {
  const ings = template.items.map((item) => lookup(table, item.ingredient));
  const R = rows(
    ings.map((i) => i.per100g),
    target,
  );
  const x = template.items.map((item) => item.grams);
  const lo = template.items.map((item, i) =>
    item.fixed
      ? item.grams
      : (item.min ?? (ings[i]?.group === "vegetable" ? item.grams : item.grams * MIN_SHARE)),
  );
  const hi = template.items.map((item) => (item.fixed ? item.grams : (item.max ?? item.grams * 3)));
  const r = R.map((row) => row.a.reduce((s, ai, i) => s + ai * (x[i] ?? 0), 0) - row.target);

  for (let sweep = 0; sweep < SWEEPS; sweep++) {
    for (let i = 0; i < x.length; i++) {
      if (lo[i] === hi[i]) continue;
      const xi = x[i] ?? 0;
      const g = template.items[i]?.grams || 1;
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
      const next = Math.min(hi[i] ?? Infinity, Math.max(lo[i] ?? 0, num / den));
      R.forEach((row, k) => (r[k] = (r[k] ?? 0) + (row.a[i] ?? 0) * (next - xi)));
      x[i] = next;
    }
  }

  return {
    template: template.id,
    name: template.name,
    ...(template.tags ? { tags: [...template.tags] } : {}),
    items: template.items
      .map((item, i) => ({ ingredient: item.ingredient, grams: Math.round(x[i] ?? 0) }))
      .filter((p) => p.grams > 0),
  };
}

/** The template as written, unfitted. */
export function mealFromTemplate(template: MealTemplate): Meal {
  return {
    template: template.id,
    name: template.name,
    ...(template.tags ? { tags: [...template.tags] } : {}),
    items: template.items.map((item) => ({ ingredient: item.ingredient, grams: item.grams })),
  };
}

/**
 * Re-fit a meal the user has edited: keep its ingredients and current grams as the
 * starting shape, and keep fixed what the original template fixed (eggs, walnuts).
 */
export function refitMeal(
  meal: Meal,
  template: MealTemplate | undefined,
  target: MealTarget,
  table: IngredientTable,
): Meal {
  const fixed = new Set(template?.items.filter((i) => i.fixed).map((i) => i.ingredient));
  return fitMeal(
    {
      id: meal.template,
      name: meal.name,
      slot: template?.slot ?? "lunch",
      ...(meal.tags ? { tags: meal.tags } : {}),
      // A zero-gram start would also cap the item at zero.
      items: meal.items.map((p) => ({
        ingredient: p.ingredient,
        grams: Math.max(p.grams, 1),
        fixed: fixed.has(p.ingredient),
      })),
    },
    target,
    table,
  );
}
