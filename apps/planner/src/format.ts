import {
  SLOT_NAME,
  SLOTS,
  type Check,
  type Household,
  type MacroSplit,
  type Slot,
} from "@cooken/plan";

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

/** Words in a list: "a", "a and b", "a, b and c". */
const listed = (words: readonly string[]) =>
  words.length < 3 ? words.join(" and ") : `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`;

/** How a check reads when a day misses it. */
const MISSED: Partial<Record<Check["id"], string>> = {
  meals: "a breakfast and a lunch",
  macros: "the 30/30/40 split",
  "fiber-veg": "40 g fiber or 1 lb vegetables",
  walnuts: "the 1/4 cup of walnuts",
};

/**
 * What a day misses, in words ("it misses: 1750-1800 kcal, the 30/30/40 split, and a meal is not
 * realistic"); null when it misses nothing.
 */
export function misses(checks: readonly Check[]): string | null {
  const off = checks.filter((c) => !c.pass);
  const words = off.filter((c) => c.id !== "realistic").map((c) => MISSED[c.id] ?? c.label);
  const unrealistic = off.some((c) => c.id === "realistic");
  if (!words.length) return unrealistic ? "a meal is not realistic" : null;
  return `it misses: ${listed(words)}${unrealistic ? ", and a meal is not realistic" : ""}`;
}
