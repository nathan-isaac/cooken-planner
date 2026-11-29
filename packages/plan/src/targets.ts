/** The user's daily criteria (docs/notes.md) with the tolerances we assume. */
export const TARGETS = {
  kcal: { min: 1750, max: 1800 },
  /** Share of energy; see macroSplit. */
  macros: { protein: 0.3, carbs: 0.3, fat: 0.4 },
  /** Allowed deviation per macro share (0.02 = 2 percentage points). */
  macroTolerance: 0.02,
  fiberMin: 40,
  /** 1 lb. */
  vegetablesMin: 453.6,
  /** 1/4 cup of walnuts, from the walnut `cup` unit; fallback if the unit is missing. */
  walnutsCups: 0.25,
  walnutsFallbackGrams: 29,
  maxEggsPerMeal: 3,
} as const;
