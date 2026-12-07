import {
  AD_HOC,
  EMPTY_DAY,
  isLinked,
  templatesOf,
  type Day,
  type DayMeal,
  type OwnMeal,
} from "./day.ts";
import {
  MAIN_SLOTS,
  SLOTS,
  type MainSlot,
  type Meal,
  type MealRow,
  type MealTemplate,
  type Slot,
  type TemplateItem,
} from "./fit.ts";
import { isObject } from "./json.ts";
import type { IngredientTable } from "./nutrition.ts";
import { KINDS, ROLES, type MealKind, type Role } from "./realism.ts";

/** The day the user is editing, as kept between visits. */
export interface SavedDay {
  day: Day;
  /** The day was last set by the planner (generated, chosen, swapped or balanced), not by hand. */
  fitted: boolean;
  /** The planner's last fit landed on household portions (see snapDay). */
  snapped: boolean;
}

/**
 * How a day is stored (version 2): the day as it is, each meal with the foods
 * of its template's rows in order when saved (`rows`), so a meal whose template
 * rows changed since is told apart from one with a row swapped.
 */
interface SavedV2 {
  v: 2;
  fitted: boolean;
  snapped: boolean;
  day: { meals: (DayMeal & { rows?: string[] })[]; adhoc: readonly MealTemplate[] };
}

/** Version 1: breakfast and lunch by name, locks beside them. */
interface SavedV1 {
  plan: Record<"breakfast" | "lunch", unknown>;
  locks: Record<"breakfast" | "lunch", unknown>;
  fitted?: unknown;
}

const isSlot = (v: unknown): v is Slot => SLOTS.includes(v as Slot);
const isMainSlot = (v: unknown): v is MainSlot => MAIN_SLOTS.includes(v as MainSlot);
const isGrams = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v >= 0;

/** A value ready for JSON.stringify. */
export function encodeSaved(saved: SavedDay, templates: readonly MealTemplate[]): unknown {
  const { day, fitted, snapped } = saved;
  const known = templatesOf(day, templates);
  const meals = day.meals.map((m) => {
    const template = isLinked(m) ? undefined : known.find((t) => t.id === m.template);
    return template ? { ...m, rows: rowsOf(template) } : m;
  });
  const value: SavedV2 = { v: 2, fitted, snapped, day: { ...day, meals } };
  return value;
}

/** The foods of a template's rows, in order. */
const rowsOf = (template: MealTemplate) => template.items.map((t) => t.ingredient);

/** What the browser keeps: this version's save and the one from before v2, each null when absent. */
export interface Stored {
  current: string | null;
  previous: string | null;
}

/**
 * The day to open with. The save from before v2 is read only when there is no
 * v2 save at all: a v2 save that no longer fits the data (renamed ingredients
 * or meals, a different shape, broken JSON) opens nothing (`unreadable`), so a
 * stale older day never comes back. Never throws.
 */
export function openSaved(
  stored: Stored,
  templates: readonly MealTemplate[],
  table: IngredientTable,
): { saved: SavedDay | null; unreadable: boolean } {
  if (stored.current === null) {
    const saved = stored.previous === null ? null : decodeText(stored.previous, templates, table);
    return { saved, unreadable: false };
  }
  const saved = decodeText(stored.current, templates, table);
  return { saved, unreadable: saved === null };
}

function decodeText(
  text: string,
  templates: readonly MealTemplate[],
  table: IngredientTable,
): SavedDay | null {
  try {
    return decodeSaved(JSON.parse(text), templates, table);
  } catch {
    return null;
  }
}

/**
 * A saved day read back (this version's, or a breakfast-and-lunch save from
 * before a day was a list of meals), or null when it no longer fits the
 * current data.
 */
function decodeSaved(
  value: unknown,
  templates: readonly MealTemplate[],
  table: IngredientTable,
): SavedDay | null {
  if (!isObject(value)) return null;
  if (value.v === 2) return decodeV2(value, templates, table);
  return "v" in value ? null : decodeV1(value, templates, table);
}

function decodeV2(
  value: Record<string, unknown>,
  templates: readonly MealTemplate[],
  table: IngredientTable,
): SavedDay | null {
  const { day, fitted } = value;
  // Saves from before portions were snapped have no flag: their grams are as fitted.
  const snapped = value.snapped === true;
  if (typeof fitted !== "boolean" || !isObject(day)) return null;
  if (!Array.isArray(day.adhoc) || !Array.isArray(day.meals)) return null;
  const adhoc = day.adhoc.map((t) => restoreTemplate(t, table));
  if (adhoc.some((t) => !t)) return null;
  const known = templatesOf({ ...EMPTY_DAY, adhoc: adhoc as MealTemplate[] }, templates);
  const meals = day.meals.map((m) => restoreDayMeal(m, known, table));
  if (meals.some((m) => !m)) return null;
  const restored = checkedDay(meals as DayMeal[], adhoc as MealTemplate[]);
  return restored && { day: restored, fitted, snapped };
}

function decodeV1(
  value: Record<string, unknown>,
  templates: readonly MealTemplate[],
  table: IngredientTable,
): SavedDay | null {
  if (!isObject(value.plan) || !isObject(value.locks)) return null;
  const { plan, locks } = value as unknown as SavedV1;
  const meals: DayMeal[] = [];
  for (const slot of MAIN_SLOTS) {
    const locked = locks[slot];
    if (typeof locked !== "boolean") return null;
    if (plan[slot] === null) continue;
    const meal = restoreMeal(plan[slot], templates, table);
    if (!meal) return null;
    meals.push({ ...meal, slot, locked });
  }
  // Older saves have no flag: treat them as hand-edited, so nothing is re-fitted unasked.
  return { day: { meals, adhoc: [] }, fitted: value.fitted === true, snapped: false };
}

/** Meals in slot order, one per slot, every copy of a meal of its own. */
function checkedDay(meals: DayMeal[], adhoc: MealTemplate[]): Day | null {
  const slots = meals.map((m) => m.slot);
  const ordered = slots.every((s, i) => i === 0 || SLOTS.indexOf(slots[i - 1]!) < SLOTS.indexOf(s));
  const owned = (slot: Slot) => meals.some((m) => m.slot === slot && !isLinked(m));
  if (!ordered || meals.some((m) => isLinked(m) && !owned(m.link))) return null;
  return { meals, adhoc };
}

function restoreDayMeal(
  v: unknown,
  templates: readonly MealTemplate[],
  table: IngredientTable,
): DayMeal | null {
  if (!isObject(v) || !isSlot(v.slot)) return null;
  if ("link" in v)
    return isSlot(v.link) && v.link !== v.slot ? { slot: v.slot, link: v.link } : null;
  if (typeof v.locked !== "boolean") return null;
  const meal = restoreMeal(v, templates, table);
  return meal && ({ ...meal, slot: v.slot, locked: v.locked } satisfies OwnMeal);
}

function restoreRow(p: unknown, table: IngredientTable): MealRow | null {
  if (!isObject(p) || typeof p.ingredient !== "string" || !table.has(p.ingredient)) return null;
  if (!isGrams(p.grams)) return null;
  // Saves from before ingredient locks (2026-12-06) have none: every row unlocked.
  if (p.locked !== undefined && typeof p.locked !== "boolean") return null;
  const lock = p.locked ? { locked: true } : {};
  const row = p.templateRow;
  if (row === undefined) return { ingredient: p.ingredient, grams: p.grams, ...lock };
  if (!Number.isInteger(row) || (row as number) < 0) return null;
  return { ingredient: p.ingredient, grams: p.grams, templateRow: row as number, ...lock };
}

/**
 * For a save that does not say what its template's rows were: whether its rows
 * still point at the right ones. Each at a row the template has, no two at
 * one, and a row whose food differs from its template row's (a swap keeps the
 * row and its bounds) eats a food the template has nowhere else. Fails for the
 * pancake breakfast saved before 2026-12-05, when its four batter rows became one.
 */
function tiedRight(items: readonly MealRow[], template: MealTemplate): boolean {
  const rows = items.flatMap((p) => (p.templateRow === undefined ? [] : [p.templateRow]));
  if (new Set(rows).size !== rows.length) return false;
  return items.every((p) => {
    if (p.templateRow === undefined) return true;
    const own = template.items[p.templateRow];
    if (!own) return false;
    return (
      own.ingredient === p.ingredient || !template.items.some((t) => t.ingredient === p.ingredient)
    );
  });
}

function restoreMeal(
  v: unknown,
  templates: readonly MealTemplate[],
  table: IngredientTable,
): Meal | null {
  if (!isObject(v) || typeof v.template !== "string" || typeof v.name !== "string") return null;
  const template = templates.find((t) => t.id === v.template);
  if (!template || !Array.isArray(v.items)) return null;
  const items = v.items.map((p) => restoreRow(p, table));
  if (items.some((p) => !p)) return null;
  const saved = { template: v.template, name: v.name, items: items as MealRow[] };
  const rows = v.rows;
  const unchanged = Array.isArray(rows)
    ? rows.length === template.items.length && rowsOf(template).every((id, i) => rows[i] === id)
    : saved.items.some((p) => p.templateRow !== undefined) && tiedRight(saved.items, template);
  if (!unchanged) return withTemplateRows(saved, template);
  return saved.items.every((p) => p.templateRow === undefined || template.items[p.templateRow])
    ? saved
    : null;
}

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
