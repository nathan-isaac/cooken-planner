import { matchScore } from "./search.ts";
import type { Ingredient } from "./nutrition.ts";

export type MacroGroup = "protein" | "carbs" | "fat" | "seasoning";

export const MACRO_GROUP_LABELS: Record<MacroGroup, string> = {
  protein: "Protein",
  carbs: "Carbs",
  fat: "Fat",
  seasoning: "Seasonings (near-zero kcal)",
};

const ORDER: MacroGroup[] = ["protein", "carbs", "fat", "seasoning"];
/** A spoonful under this many kcal makes an ingredient a seasoning. */
const SEASONING_KCAL_PER_SPOON = 10;

/**
 * Seasonings first: anything whose teaspoon (or tablespoon, when it has no
 * teaspoon) is under 10 kcal, or that has no energy at all. Otherwise the macro
 * that gives the most of its kcal per 100 g, using 4/4/9 kcal per gram.
 */
export function macroGroup(ingredient: Ingredient): MacroGroup {
  const { per100g, units } = ingredient;
  const spoon = units?.tsp ?? units?.tbsp;
  if (
    per100g.kcal === 0 ||
    (spoon !== undefined && (per100g.kcal * spoon) / 100 < SEASONING_KCAL_PER_SPOON)
  )
    return "seasoning";
  const energy = { protein: per100g.protein * 4, carbs: per100g.carbs * 4, fat: per100g.fat * 9 };
  if (energy.protein >= energy.carbs && energy.protein >= energy.fat) return "protein";
  return energy.carbs >= energy.fat ? "carbs" : "fat";
}

export interface MacroSection {
  group: MacroGroup;
  label: string;
  ingredients: Ingredient[];
}

/** Ingredients by main macro (protein, carbs, fat, then seasonings), alphabetical within each. */
export function groupByMacro(ingredients: readonly Ingredient[]): MacroSection[] {
  return ORDER.map((group) => ({
    group,
    label: MACRO_GROUP_LABELS[group],
    ingredients: ingredients
      .filter((i) => macroGroup(i) === group)
      .sort((a, b) => a.name.localeCompare(b.name)),
  })).filter((g) => g.ingredients.length > 0);
}

/**
 * Sections narrowed to the ingredients that match the query (name or alias,
 * any word order, small typos forgiven; see `matchScore`), best match first;
 * sections are ordered by their best match and dropped when empty. An empty
 * query keeps everything as it is.
 */
export function filterSections<S extends { ingredients: readonly Ingredient[] }>(
  sections: readonly S[],
  query: string,
): S[] {
  if (!query.trim()) return [...sections];
  const ranked: { section: S; best: number }[] = [];
  for (const s of sections) {
    const hits = s.ingredients
      .map((ingredient) => ({ ingredient, score: matchScore(ingredient, query) }))
      .filter((h): h is { ingredient: Ingredient; score: number } => h.score !== undefined)
      .sort((a, b) => a.score - b.score);
    const best = hits[0]?.score;
    if (best !== undefined)
      ranked.push({ section: { ...s, ingredients: hits.map((h) => h.ingredient) }, best });
  }
  return ranked.sort((a, b) => a.best - b.best).map((r) => r.section);
}
