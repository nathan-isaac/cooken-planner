import { AD_HOC } from "./day.ts";
import {
  MAIN_SLOTS,
  type MainSlot,
  type Meal,
  type MealRow,
  type MealTemplate,
  type TemplateItem,
} from "./fit.ts";
import { isObject } from "./json.ts";
import type { IngredientTable } from "./nutrition.ts";
import { KINDS, ROLES, type MealKind, type Role } from "./realism.ts";

/*
 * Reading meals back from stored or shared JSON: a save (saved.ts) and a link (share.ts) check
 * them the same way. Internal to the package: index.ts does not export it.
 */

export const isGrams = (v: unknown): v is number =>
  typeof v === "number" && Number.isFinite(v) && v >= 0;
const isMainSlot = (v: unknown): v is MainSlot => MAIN_SLOTS.includes(v as MainSlot);

/**
 * Rows of a save from before rows knew their template row, or from before the
 * template's rows changed: matched to it by ingredient; a row whose food the
 * template lacks (a swapped-in or added food) is tied to none, so it takes the
 * bounds of an added row.
 */
export function withTemplateRows(meal: Meal, template: MealTemplate): Meal {
  const free = template.items.map((t, i) => ({ ingredient: t.ingredient, i }));
  const items = meal.items.map(({ ingredient, grams, locked }): MealRow => {
    const at = free.findIndex((t) => t.ingredient === ingredient);
    const row = { ingredient, grams, ...(locked ? { locked } : {}) };
    return at < 0 ? row : { ...row, templateRow: free.splice(at, 1)[0]!.i };
  });
  return { ...meal, items };
}

/** A meal made up for one day: its id starts with AD_HOC, every row a known food with a role. */
export function restoreTemplate(v: unknown, table: IngredientTable): MealTemplate | null {
  if (!isObject(v) || typeof v.id !== "string" || !v.id.startsWith(AD_HOC)) return null;
  const { id, name, slot, kind, note } = v;
  if (typeof name !== "string" || !isMainSlot(slot) || !Array.isArray(v.items)) return null;
  if (kind !== undefined && !KINDS.includes(kind as MealKind)) return null;
  if (note !== undefined && typeof note !== "string") return null;
  const items = v.items.map((i) => restoreTemplateItem(i, table));
  if (items.length === 0 || items.some((i) => !i)) return null;
  return {
    id,
    name,
    slot,
    kind: kind as MealKind | undefined,
    note,
    items: items as TemplateItem[],
  };
}

function restoreTemplateItem(v: unknown, table: IngredientTable): TemplateItem | null {
  if (!isObject(v) || !isRow(v, table)) return null;
  const { ingredient, grams, role, min, max, fixed } = v;
  return limitsHold(grams as number, v)
    ? ({ ingredient, grams, role, min, max, fixed } as TemplateItem)
    : null;
}

/** A known food in one of the roles, with grams. */
const isRow = (v: Record<string, unknown>, table: IngredientTable) =>
  typeof v.ingredient === "string" &&
  table.has(v.ingredient) &&
  isGrams(v.grams) &&
  ROLES.includes(v.role as Role);

/** A fixed row has no bounds; any other row's grams sit within its bounds (each optional). */
function limitsHold(grams: number, { min, max, fixed }: Record<string, unknown>): boolean {
  if (fixed !== undefined && typeof fixed !== "boolean") return false;
  return fixed ? min === undefined && max === undefined : within(grams, min, max);
}

const orElse = (v: unknown, otherwise: number) => (v === undefined ? otherwise : v);

function within(grams: number, min: unknown, max: unknown): boolean {
  const lo = orElse(min, 0);
  const hi = orElse(max, grams);
  return isGrams(lo) && isGrams(hi) && lo <= grams && grams <= hi;
}
