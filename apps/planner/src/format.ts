import type { MacroSplit, Slot } from "@cooken/plan";

export const SLOT_LABEL: Record<Slot, string> = {
  breakfast: "Breakfast",
  lunch: "Lunch",
  extra: "Third meal",
};
/** A whole number, without a unit. */
export const num = (n: number) => `${Math.round(n)}`;
export const kcal = num;

export const grams = (n: number) => `${Math.round(n)} g`;
export const pct = (n: number) => `${Math.round(n * 100)}%`;
export const ratio = (s: MacroSplit) => `${pct(s.protein)} / ${pct(s.carbs)} / ${pct(s.fat)}`;
