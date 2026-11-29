import type { Day } from "./week.ts";

/** The user's criteria (docs/raw/2026-11-28-meal-plan.md) with the tolerances we assume. */
export const TARGETS = {
  kcal: { min: 1750, max: 1800 },
  /** Share of energy; see macroSplit. */
  macros: { protein: 0.3, carbs: 0.3, fat: 0.4 },
  /** Allowed deviation per macro share for a day (0.02 = 2 percentage points). */
  macroTolerance: 0.02,
  fiberMin: 40,
  /** 1 lb. */
  vegetablesMin: 453.6,
  /** 1/4 cup of walnuts, from the walnut `cup` unit; fallback if the unit is missing. */
  walnutsCups: 0.25,
  walnutsFallbackGrams: 29,
  eggDays: ["mon", "tue", "thu", "fri"] satisfies Day[] as Day[],
  maxEggsPerMeal: 3,
  chickenDays: ["wed", "thu", "fri"] satisfies Day[] as Day[],
  fishDays: ["wed", "thu", "fri"] satisfies Day[] as Day[],
  shakeDay: "wed" satisfies Day as Day,
  /** "Same kcal and same ratio" across meals of one slot. */
  sameMealKcalSpread: 20,
  sameMealMacroSpread: 0.02,
} as const;
