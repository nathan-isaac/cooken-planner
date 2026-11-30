import ingredientsJson from "../data/ingredients.json";
import mealsJson from "../data/meals.json";
import recipesJson from "../data/recipes.json";
import type { MealTemplate } from "./fit.ts";
import { toTable, type Ingredient, type IngredientTable } from "./nutrition.ts";
import { ingredientFromRecipe, type Recipe } from "./recipe.ts";

/** Batches the user cooks from their own recipes; each becomes an ingredient. */
export const RECIPES: readonly Recipe[] = recipesJson as Recipe[];

const BOUGHT: readonly Ingredient[] = ingredientsJson as Ingredient[];
const boughtTable = toTable(BOUGHT);

/**
 * The bundled nutrition table (per 100 g, source per item): bought ingredients
 * from the JSON, then each recipe's ingredient computed from its parts.
 */
export const INGREDIENTS: readonly Ingredient[] = [
  ...BOUGHT,
  ...RECIPES.map((r) => ingredientFromRecipe(r, boughtTable)),
];
export const TABLE: IngredientTable = toTable(INGREDIENTS);

/** The user's meal list as templates with default grams. */
export const MEALS: readonly MealTemplate[] = mealsJson as MealTemplate[];
