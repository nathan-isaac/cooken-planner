import { SLOT_NAME, SLOTS, type Household, type MacroSplit, type Slot } from "@cooken/plan";

/** A slot's name as a heading, e.g. "Third meal". */
export const SLOT_LABEL = Object.fromEntries(
  SLOTS.map((s) => [s, SLOT_NAME[s].charAt(0).toUpperCase() + SLOT_NAME[s].slice(1)]),
) as Record<Slot, string>;
/** A whole number, without a unit. */
export const num = (n: number) => `${Math.round(n)}`;
export const kcal = num;

export const grams = (n: number) => `${Math.round(n)} g`;
export const pct = (n: number) => `${Math.round(n * 100)}%`;
export const ratio = (s: MacroSplit) => `${pct(s.protein)} / ${pct(s.carbs)} / ${pct(s.fat)}`;

const FRACTION: Record<number, string> = {
  0.125: "⅛",
  0.25: "¼",
  0.375: "⅜",
  0.5: "½",
  0.625: "⅝",
  0.75: "¾",
  0.875: "⅞",
};
/** Units said the same for one or more. */
const SAME_PLURAL = new Set(["tbsp", "tsp", "oz"]);

/** A household amount in words, e.g. "1⅜ cups", "½ banana", "3 eggs". */
export function householdAmount({ amount, unit }: Household): string {
  const whole = Math.floor(amount + 1e-9);
  const part = FRACTION[Math.round((amount - whole) * 8) / 8] ?? "";
  const plural = amount > 1 && !SAME_PLURAL.has(unit);
  return `${whole || ""}${part} ${unit}${plural ? "s" : ""}`;
}
