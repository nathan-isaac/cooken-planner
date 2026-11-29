import type { MacroSplit } from "@cooken/plan";

export const kcal = (n: number) => `${Math.round(n)}`;
export const grams = (n: number) => `${Math.round(n)} g`;
export const pct = (n: number) => `${Math.round(n * 100)}%`;
export const ratio = (s: MacroSplit) => `${pct(s.protein)} / ${pct(s.carbs)} / ${pct(s.fat)}`;
