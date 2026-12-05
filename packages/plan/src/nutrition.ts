import type { Bounds, Role } from "./realism.ts";

/** Nutrient amounts; per 100 g in the table, absolute (kcal, grams) once summed. */
export interface Nutrients {
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number;
}

export type IngredientGroup =
  | "protein"
  | "dairy"
  | "fat"
  | "vegetable"
  | "starch"
  | "fruit"
  | "grain"
  | "legume"
  | "nut-seed"
  | "sweetener"
  | "condiment"
  | "other";

/** What the weekly rules and the realism gate's ratios (data/realism.json) look for in a meal. */
export type IngredientTag =
  | "egg"
  | "chicken"
  | "fish"
  | "walnut"
  | "rice"
  | "protein-powder"
  | "yogurt";

export interface Ingredient {
  id: string;
  name: string;
  group: IngredientGroup;
  tags?: IngredientTag[];
  /** Its usual job in a meal when its food group says otherwise (soy milk is a liquid). */
  role?: Role;
  /**
   * Grams a row of it may take when it is not a template's own row (added or
   * pasted), when its role's range does not suit it: avocado is a fat eaten
   * by the half fruit, oil by the spoon.
   */
  range?: Bounds;
  /**
   * Comes only whole, counted in this one of its units (an egg, a tortilla): a row
   * holds a whole number of them, which the user picks within `range`; the
   * planner never splits or rescales it (see countOf).
   */
  whole?: string;
  /** A part of the user's batch recipes that is not eaten as it is (gluten flour): never suggested. */
  recipeOnly?: boolean;
  /** Other names the user may search by, e.g. "way" for whey. */
  aliases?: string[];
  per100g: Nutrients;
  /** Grams per household unit, e.g. { egg: 50 } or { cup: 117 }. */
  units?: Record<string, number>;
  source: { name: string; fdcId: number | null; description: string };
  /** Set when the values are an estimate: why, and what would make them exact. */
  estimate?: string;
}

export type IngredientTable = ReadonlyMap<string, Ingredient>;

/** A weighed ingredient in a meal. */
export interface Portion {
  ingredient: string;
  grams: number;
}

export interface MacroSplit {
  protein: number;
  carbs: number;
  fat: number;
}

export const MACROS = ["protein", "carbs", "fat"] as const;

/** Atwater factors: kcal per gram of each macro. */
export const ATWATER = { protein: 4, carbs: 4, fat: 9 } as const;

export const ZERO: Nutrients = { kcal: 0, protein: 0, carbs: 0, fat: 0, fiber: 0 };

export function toTable(ingredients: readonly Ingredient[]): IngredientTable {
  const table = new Map<string, Ingredient>();
  for (const ingredient of ingredients) {
    if (table.has(ingredient.id)) throw new Error(`duplicate ingredient id: ${ingredient.id}`);
    table.set(ingredient.id, ingredient);
  }
  return table;
}

export function lookup(table: IngredientTable, id: string): Ingredient {
  const ingredient = table.get(id);
  if (!ingredient) throw new Error(`unknown ingredient: ${id}`);
  return ingredient;
}

export function add(a: Nutrients, b: Nutrients): Nutrients {
  return {
    kcal: a.kcal + b.kcal,
    protein: a.protein + b.protein,
    carbs: a.carbs + b.carbs,
    fat: a.fat + b.fat,
    fiber: a.fiber + b.fiber,
  };
}

export function scale(n: Nutrients, f: number): Nutrients {
  return {
    kcal: n.kcal * f,
    protein: n.protein * f,
    carbs: n.carbs * f,
    fat: n.fat * f,
    fiber: n.fiber * f,
  };
}

export function nutrientsOf(portions: readonly Portion[], table: IngredientTable): Nutrients {
  let total = ZERO;
  for (const { ingredient, grams } of portions)
    total = add(total, scale(lookup(table, ingredient).per100g, grams / 100));
  return total;
}

/**
 * Share of energy from each macro, as fractions summing to 1.
 * Uses Atwater factors (4/4/9 kcal per g) so the split does not depend on the
 * table's measured kcal; carbs include fiber, as USDA reports them.
 */
export function macroSplit(n: Nutrients): MacroSplit {
  const p = n.protein * ATWATER.protein;
  const c = n.carbs * ATWATER.carbs;
  const f = n.fat * ATWATER.fat;
  const total = p + c + f;
  if (total === 0) return { protein: 0, carbs: 0, fat: 0 };
  return { protein: p / total, carbs: c / total, fat: f / total };
}

/** Grams of ingredients carrying a tag. */
export function gramsTagged(
  portions: readonly Portion[],
  table: IngredientTable,
  tag: IngredientTag,
): number {
  let grams = 0;
  for (const p of portions) if (lookup(table, p.ingredient).tags?.includes(tag)) grams += p.grams;
  return grams;
}

export function gramsInGroup(
  portions: readonly Portion[],
  table: IngredientTable,
  group: IngredientGroup,
): number {
  let grams = 0;
  for (const p of portions) if (lookup(table, p.ingredient).group === group) grams += p.grams;
  return grams;
}

/** Whole eggs in a set of portions, using each egg ingredient's `egg` unit weight. */
export function eggCount(portions: readonly Portion[], table: IngredientTable): number {
  let eggs = 0;
  for (const p of portions) {
    const ing = lookup(table, p.ingredient);
    if (!ing.tags?.includes("egg")) continue;
    const perEgg = ing.units?.egg;
    if (!perEgg) throw new Error(`egg ingredient without an egg unit: ${ing.id}`);
    eggs += p.grams / perEgg;
  }
  return eggs;
}
