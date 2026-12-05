import {
  add,
  nutrientsOf,
  scale,
  type Ingredient,
  type IngredientGroup,
  type IngredientTable,
  type Portion,
} from "./nutrition.ts";
import type { Bounds } from "./realism.ts";

/** A batch the user cooks (e.g. homemade seitan) that is then used as an ingredient. */
export interface Recipe {
  /** Id, name and group of the ingredient the batch makes. */
  id: string;
  name: string;
  group: IngredientGroup;
  /** Other names the user may search by. */
  aliases?: string[];
  /** Grams per household unit of the finished batch, e.g. { cup: 240 }. */
  units?: Record<string, number>;
  /** Grams a row of it may take when added or pasted, when its role's range does not suit it. */
  range?: Bounds;
  /** Where the recipe comes from. */
  source: string;
  /** Everything that goes into the batch, by weight. */
  batch: Portion[];
  /**
   * What the batch cooks in, e.g. a broth. Only what the batch soaks up is
   * eaten: the cooked weight over the raw batch weight, at the liquid's makeup.
   */
  cookingLiquid?: Portion[];
  /**
   * The finished batch's weight. `estimate` says why the grams are a guess,
   * until the user weighs a batch: then `weighed` says when, and `note` how.
   */
  cooked: { grams: number; estimate?: string; weighed?: string; note?: string };
}

const weight = (portions: readonly Portion[]) => portions.reduce((g, p) => g + p.grams, 0);

/**
 * The ingredient a recipe makes, per 100 g of the cooked batch: the batch's
 * ingredients plus any cooking liquid it soaked up, over the cooked weight.
 * A batch that weighs less cooked than raw (water cooked off) soaked up nothing.
 */
export function ingredientFromRecipe(recipe: Recipe, table: IngredientTable): Ingredient {
  const { cooked } = recipe;
  if (!(cooked.grams > 0)) throw new Error(`recipe ${recipe.id}: cooked grams must be positive`);
  const raw = weight(recipe.batch);
  const liquid = recipe.cookingLiquid ?? [];
  const soaked = liquid.length ? Math.max(0, cooked.grams - raw) : 0;
  const total = soaked
    ? add(
        nutrientsOf(recipe.batch, table),
        scale(nutrientsOf(liquid, table), soaked / weight(liquid)),
      )
    : nutrientsOf(recipe.batch, table);
  return {
    id: recipe.id,
    name: recipe.name,
    group: recipe.group,
    ...(recipe.aliases ? { aliases: recipe.aliases } : {}),
    ...(recipe.units ? { units: recipe.units } : {}),
    ...(recipe.range ? { range: recipe.range } : {}),
    per100g: scale(total, 100 / cooked.grams),
    ...(cooked.estimate ? { estimate: cooked.estimate } : {}),
    source: {
      name: cooked.estimate ? "Your recipe (estimate)" : "Your recipe",
      fdcId: null,
      description: `${recipe.source}. ${raw} g raw batch, ${cooked.grams} g cooked${
        cooked.weighed ? ` (weighed ${cooked.weighed})` : ""
      }${soaked ? `, ${Math.round(soaked)} g of cooking liquid soaked up` : ""}`,
    },
  };
}
