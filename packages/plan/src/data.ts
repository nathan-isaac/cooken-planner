import ingredientsJson from "../data/ingredients.json";
import mealsJson from "../data/meals.json";
import recipesJson from "../data/recipes.json";
import usdaJson from "../data/usda.generated.json";
import type { MealTemplate } from "./fit.ts";
import { toTable, type Ingredient, type IngredientTable, type Nutrients } from "./nutrition.ts";
import { ingredientFromRecipe, type Recipe } from "./recipe.ts";

/**
 * A bought ingredient as stored: USDA foods name their entry in Statitrak's
 * catalog (`usda`) and take its values from usda.generated.json; anything
 * else (labels, estimates) carries its own values and cited source.
 */
type Entry = Omit<Ingredient, "per100g" | "source"> &
  ({ usda: string; fiberFrom?: string } | Pick<Ingredient, "per100g" | "source">);

interface CatalogFood {
  name: string;
  dataType: string;
  fdcId: number;
  /** Fiber is null where USDA has no value (and no twin has one). */
  per100g: Omit<Nutrients, "fiber"> & { fiber: number | null };
  /** The catalog food the fiber was taken from, when not this one. */
  fiberFrom?: string;
}

const usda = usdaJson as { catalog: { version: string }; foods: Record<string, CatalogFood> };
const DATA_TYPE: Record<string, string> = {
  foundation: "Foundation",
  sr_legacy: "SR Legacy",
  fndds: "FNDDS",
};

function fromCatalog(entry: Entry): Ingredient {
  if (!("usda" in entry)) return entry;
  const { usda: id, fiberFrom: _, ...rest } = entry;
  const food = usda.foods[id];
  if (!food) throw new Error(`${entry.id}: ${id} is missing from usda.generated.json`);
  return {
    ...rest,
    // The planner needs a number; no USDA fiber value counts as none.
    per100g: { ...food.per100g, fiber: food.per100g.fiber ?? 0 },
    source: {
      name: `USDA FDC (${DATA_TYPE[food.dataType] ?? food.dataType}), catalog ${usda.catalog.version} ${id}`,
      fdcId: food.fdcId,
      description: food.fiberFrom ? `${food.name}; fiber from ${food.fiberFrom}` : food.name,
    },
  };
}

/** Batches the user makes from their own recipes; each becomes an ingredient. */
const RECIPES: readonly Recipe[] = recipesJson as Recipe[];

const BOUGHT: readonly Ingredient[] = (ingredientsJson as Entry[]).map(fromCatalog);
const boughtTable = toTable(BOUGHT);

/**
 * The bundled nutrition table (per 100 g, source per item): bought ingredients,
 * then each recipe's ingredient computed from its parts.
 */
export const INGREDIENTS: readonly Ingredient[] = [
  ...BOUGHT,
  ...RECIPES.map((r) => ingredientFromRecipe(r, boughtTable)),
];
export const TABLE: IngredientTable = toTable(INGREDIENTS);

/** The user's meal list as templates with default grams. */
export const MEALS: readonly MealTemplate[] = mealsJson as MealTemplate[];
