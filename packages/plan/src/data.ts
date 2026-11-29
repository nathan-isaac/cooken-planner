import ingredientsJson from "../data/ingredients.json";
import mealsJson from "../data/meals.json";
import type { MealTemplate } from "./fit.ts";
import { toTable, type Ingredient, type IngredientTable } from "./nutrition.ts";

/** The bundled nutrition table (per 100 g, source per item). Swap the JSON to change it. */
export const INGREDIENTS: readonly Ingredient[] = ingredientsJson as Ingredient[];
export const TABLE: IngredientTable = toTable(INGREDIENTS);

/** The user's meal list as templates with default grams. */
export const MEALS: readonly MealTemplate[] = mealsJson as MealTemplate[];
