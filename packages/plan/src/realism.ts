import realismJson from "../data/realism.json";
import { macroGroup } from "./groups.ts";
import type { Ingredient, IngredientGroup } from "./nutrition.ts";

/** The job an ingredient does in a meal: a shake's liquid, a plate's grain, a pinch of flavour. */
export type Role =
  | "liquid"
  | "protein"
  | "legume"
  | "grain"
  | "veg"
  | "fruit"
  | "seed"
  | "fat"
  | "flavour";

/** Grams a row may take, and the grams it is drawn toward. */
export interface Bounds {
  min: number;
  max: number;
  grams: number;
}

interface RoleRule {
  /** Never scaled: the row keeps the grams it has (seasonings). */
  fixed?: boolean;
  /** Bounds for a row of this role the user added, with no recipe amount behind it. */
  added?: Bounds;
}

const DATA = realismJson as {
  roles: Record<Role, RoleRule>;
  byGroup: Record<IngredientGroup, Role>;
};

/** An ingredient's usual role: its own, a seasoning's, else its food group's. */
export function roleOf(ingredient: Ingredient): Role {
  if (ingredient.role) return ingredient.role;
  return macroGroup(ingredient) === "seasoning" ? "flavour" : DATA.byGroup[ingredient.group];
}

/** Eggs come whole and walnuts are the daily 1/4 cup: never scaled, never suggested. */
export const neverScaled = (ingredient: Ingredient) =>
  ingredient.tags?.some((t) => t === "egg" || t === "walnut") ?? false;

/** Bounds for an added row, from its role; undefined when the role keeps its grams. */
export function addedBounds(ingredient: Ingredient): Bounds | undefined {
  const rule = DATA.roles[roleOf(ingredient)];
  return rule.fixed ? undefined : rule.added;
}
